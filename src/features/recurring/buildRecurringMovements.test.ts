import { buildRecurringMovements } from './buildRecurringMovements'
import { recurringMovementId, recurringItemId } from './deterministicId'

/**
 * RED spec for the pure catch-up generator used by the lazy-sync (T6.3).
 *
 * buildRecurringMovements(rules, lastSyncDate, now) walks each active `auto`
 * rule from its `nextExecutionDate`, advancing by frequency, and emits one
 * SyncAction (movement + embedded items + item_tags) per occurrence that falls
 * in the half-open window (lastSyncDate, now). Boundary semantics:
 *   - lower bound EXCLUSIVE: lastSyncDate is the "already generated up to here"
 *     watermark, so an occurrence exactly on it is skipped.
 *   - upper bound EXCLUSIVE: an occurrence dated exactly `now` is left for the
 *     next run, which is why a weekly rule 21 days late yields 3, not 4.
 * A null lastSyncDate means "no prior watermark" (no lower gate).
 *
 * Ids come from the deterministic-id utility so the server cron and this client
 * converge on the same rows (risk R6). Neither module exists yet — RED.
 */

const RULE_ID = '11111111-1111-4111-8111-111111111111'
const TAG_ID = 'tag-uuid-1'

type Frequency = 'weekly' | 'biweekly' | 'monthly'

interface RuleFixtureOptions {
  executionType?: 'auto' | 'manual'
  frequency?: Frequency
  nextExecutionDate?: string
  deletedAt?: string | null
}

// Builds a recurring-rule fixture shaped like the rows persisted in recurringStore.
function makeRule(overrides: RuleFixtureOptions = {}) {
  return {
    id: RULE_ID,
    executionType: overrides.executionType ?? 'auto',
    frequency: overrides.frequency ?? 'weekly',
    nextExecutionDate: overrides.nextExecutionDate ?? '2026-06-09',
    deletedAt: overrides.deletedAt ?? null,
    movementTemplate: {
      type: 'expense',
      description: 'Netflix',
      total_amount: 15.99,
      items: [{ name: 'Plan Premium', price: 15.99, quantity: 1, tags: [TAG_ID] }],
    },
  }
}

const NOW = new Date('2026-06-30T00:00:00.000Z')

describe('buildRecurringMovements', () => {
  describe('a due `auto` rule', () => {
    it('produces one occurrence with a deterministic id, items and item_tags', () => {
      // Arrange: nextExecutionDate is a single week in the past; next step lands in the future
      const rule = makeRule({ nextExecutionDate: '2026-06-27', frequency: 'weekly' })

      // Act
      const actions = buildRecurringMovements([rule], null, NOW)

      // Assert: exactly one occurrence on 2026-06-27
      expect(actions).toHaveLength(1)

      const action = actions[0]
      const expectedMovementId = recurringMovementId(RULE_ID, '2026-06-27')
      const expectedItemId = recurringItemId(RULE_ID, '2026-06-27', 0)

      expect(action).toMatchObject({
        id: expectedMovementId,
        type: 'movement',
        action: 'upsert',
      })
      // Movement payload carries the template data, the occurrence date, the recurring flag and updated_at
      expect(action.payload).toMatchObject({
        id: expectedMovementId,
        type: 'expense',
        description: 'Netflix',
        total_amount: 15.99,
        date: '2026-06-27',
        is_recurring: true,
        updated_at: NOW.toISOString(),
      })
      // Embedded items use deterministic ids, link back to the movement and include updated_at
      expect(action.items).toEqual([
        expect.objectContaining({
          id: expectedItemId,
          movement_id: expectedMovementId,
          name: 'Plan Premium',
          price: 15.99,
          quantity: 1,
          updated_at: NOW.toISOString(),
        }),
      ])
      // Embedded item_tags map item -> tag id
      expect(action.item_tags).toEqual([
        expect.objectContaining({ item_id: expectedItemId, tag_id: TAG_ID }),
      ])
    })
  })

  describe('rules that must be skipped entirely', () => {
    it('produces nothing for a `manual` rule', () => {
      // Arrange
      const rule = makeRule({ executionType: 'manual', nextExecutionDate: '2026-06-09' })

      // Act
      const actions = buildRecurringMovements([rule], null, NOW)

      // Assert
      expect(actions).toEqual([])
    })

    it('ignores a soft-deleted rule (deletedAt != null)', () => {
      // Arrange
      const rule = makeRule({
        nextExecutionDate: '2026-06-09',
        deletedAt: '2026-06-20T00:00:00.000Z',
      })

      // Act
      const actions = buildRecurringMovements([rule], null, NOW)

      // Assert
      expect(actions).toEqual([])
    })
  })

  describe('catch-up across missed periods', () => {
    it('generates exactly 3 distinct movements for a weekly rule 21 days late', () => {
      // Arrange: 2026-06-09 + 7/14/21 -> 06-09, 06-16, 06-23 are < now; 06-30 == now is excluded
      const rule = makeRule({ nextExecutionDate: '2026-06-09', frequency: 'weekly' })
      const lastSyncDate = new Date('2026-06-01T00:00:00.000Z')

      // Act
      const actions = buildRecurringMovements([rule], lastSyncDate, NOW)

      // Assert: three occurrences, three distinct dates, three distinct ids
      expect(actions).toHaveLength(3)

      const dates = actions.map((a) => (a.payload as { date: string }).date)
      expect(dates).toEqual(['2026-06-09', '2026-06-16', '2026-06-23'])
      expect(new Set(dates).size).toBe(3)

      const ids = actions.map((a) => a.id)
      expect(ids).toEqual([
        recurringMovementId(RULE_ID, '2026-06-09'),
        recurringMovementId(RULE_ID, '2026-06-16'),
        recurringMovementId(RULE_ID, '2026-06-23'),
      ])
      expect(new Set(ids).size).toBe(3)
    })

    it('does not reproduce occurrences once the watermark advances to now', () => {
      // Arrange: first run generates the backlog, then the watermark is moved to `now`
      const rule = makeRule({ nextExecutionDate: '2026-06-09', frequency: 'weekly' })
      const firstRun = buildRecurringMovements([rule], new Date('2026-06-01T00:00:00.000Z'), NOW)
      expect(firstRun.length).toBeGreaterThan(0)

      // Act: re-run with the watermark caught up to `now`
      const secondRun = buildRecurringMovements([rule], NOW, NOW)

      // Assert: nothing is regenerated
      expect(secondRun).toEqual([])
    })

    it('respects MAX_CATCHUP (366) for an extremely stale rule', () => {
      // Arrange: ~26 years of weekly occurrences would be >1300; the cap must clamp it
      const rule = makeRule({ nextExecutionDate: '2000-01-01', frequency: 'weekly' })

      // Act
      const actions = buildRecurringMovements([rule], null, NOW)

      // Assert: never exceeds the safety bound, and the bound is the limiting factor here
      expect(actions.length).toBeLessThanOrEqual(366)
      expect(actions).toHaveLength(366)
    })
  })

  describe('empty inputs', () => {
    it('returns an empty array when there are no rules', () => {
      // Act / Assert
      expect(buildRecurringMovements([], null, NOW)).toEqual([])
    })
  })
})
