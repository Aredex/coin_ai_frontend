import { buildSyncPayload } from './buildSyncPayload'
import type { SyncAction } from '@/types/sync.types'

/**
 * Pure-function spec for buildSyncPayload. No DOM, no React, no mocks — it
 * translates a SyncAction[] queue into the wire body POST /api/sync expects.
 *
 * Behaviors under test (T5.4):
 *  - empty queue → all five collections empty
 *  - collapse by id → keep the action with the most recent timestamp
 *  - grouping by type → movement | tag | recurring_rule routed correctly
 *  - delete → adds deleted_at to the payload (movements & tags)
 *  - immutability → the original action.payload is never mutated
 */

const TS_OLD = '2026-06-01T00:00:00.000Z'
const TS_NEW = '2026-06-02T00:00:00.000Z'

function buildAction(overrides: Partial<SyncAction> = {}): SyncAction {
  return {
    id: 'a1',
    action: 'upsert',
    type: 'movement',
    payload: {},
    timestamp: TS_OLD,
    ...overrides,
  }
}

describe('buildSyncPayload', () => {
  it('returns five empty collections for an empty queue', () => {
    // Act
    const payload = buildSyncPayload([])

    // Assert
    expect(payload).toEqual({
      movements: [],
      items: [],
      tags: [],
      item_tags: [],
      recurring_rules: [],
    })
  })

  it('always emits items and item_tags as empty arrays (Phase 5 scope)', () => {
    // Arrange
    const actions = [
      buildAction({ id: 'm', type: 'movement', payload: { id: 'm' } }),
      buildAction({ id: 't', type: 'tag', payload: { id: 't' } }),
    ]

    // Act
    const payload = buildSyncPayload(actions)

    // Assert
    expect(payload.items).toEqual([])
    expect(payload.item_tags).toEqual([])
  })

  describe('collapse by id', () => {
    it('keeps the action with the most recent timestamp when ids collide', () => {
      // Arrange: same id, the newer one should win regardless of array order
      const older = buildAction({ id: 'dup', payload: { v: 'old' }, timestamp: TS_OLD })
      const newer = buildAction({ id: 'dup', payload: { v: 'new' }, timestamp: TS_NEW })

      // Act
      const payload = buildSyncPayload([older, newer])

      // Assert
      expect(payload.movements).toEqual([{ v: 'new' }])
    })

    it('keeps the newer action even when it appears first in the queue', () => {
      // Arrange
      const newer = buildAction({ id: 'dup', payload: { v: 'new' }, timestamp: TS_NEW })
      const older = buildAction({ id: 'dup', payload: { v: 'old' }, timestamp: TS_OLD })

      // Act
      const payload = buildSyncPayload([newer, older])

      // Assert
      expect(payload.movements).toEqual([{ v: 'new' }])
    })
  })

  describe('grouping by type', () => {
    it('routes each action type to its matching collection', () => {
      // Arrange
      const actions = [
        buildAction({ id: 'm1', type: 'movement', payload: { id: 'm1' } }),
        buildAction({ id: 't1', type: 'tag', payload: { id: 't1' } }),
        buildAction({ id: 'r1', type: 'recurring_rule', payload: { id: 'r1' } }),
      ]

      // Act
      const payload = buildSyncPayload(actions)

      // Assert
      expect(payload.movements).toEqual([{ id: 'm1' }])
      expect(payload.tags).toEqual([{ id: 't1' }])
      expect(payload.recurring_rules).toEqual([{ id: 'r1' }])
    })
  })

  describe('delete translation', () => {
    it('adds deleted_at (= action.timestamp) for a deleted movement', () => {
      // Arrange
      const action = buildAction({
        id: 'm1',
        type: 'movement',
        action: 'delete',
        payload: { id: 'm1' },
        timestamp: TS_NEW,
      })

      // Act
      const payload = buildSyncPayload([action])

      // Assert
      expect(payload.movements).toEqual([{ id: 'm1', deleted_at: TS_NEW, updated_at: TS_NEW }])
    })

    it('adds deleted_at (= action.timestamp) for a deleted tag', () => {
      // Arrange
      const action = buildAction({
        id: 't1',
        type: 'tag',
        action: 'delete',
        payload: { id: 't1' },
        timestamp: TS_NEW,
      })

      // Act
      const payload = buildSyncPayload([action])

      // Assert
      expect(payload.tags).toEqual([{ id: 't1', deleted_at: TS_NEW, updated_at: TS_NEW }])
    })
  })

  it('does not mutate the original action.payload when translating a delete', () => {
    // Arrange
    const originalPayload = { id: 'm1' }
    const action = buildAction({
      id: 'm1',
      type: 'movement',
      action: 'delete',
      payload: originalPayload,
      timestamp: TS_NEW,
    })

    // Act
    buildSyncPayload([action])

    // Assert: the source payload is untouched (no deleted_at leaked into it)
    expect(originalPayload).toEqual({ id: 'm1' })
    expect(originalPayload).not.toHaveProperty('deleted_at')
  })

  /**
   * Phase 6 (T6.3): recurring movements arrive as a single movement action that
   * carries its `items` and `item_tags` embedded. buildSyncPayload must flatten
   * those into the top-level `items` / `item_tags` arrays of the wire payload
   * (previously always emitted as []), while still collapsing actions by id.
   *
   * SyncAction is extended with optional `items` / `item_tags` for these cases;
   * the casts below model that extension before the type change lands.
   */
  describe('embedded items and item_tags (recurring movements)', () => {
    it('flattens a movement action that carries embedded items and item_tags', () => {
      // Arrange
      const action = buildAction({
        id: 'm1',
        type: 'movement',
        action: 'upsert',
        payload: { id: 'm1', is_recurring: true },
        items: [{ id: 'i1', movement_id: 'm1', name: 'Plan Premium' }],
        item_tags: [{ item_id: 'i1', tag_id: 't1' }],
        timestamp: TS_NEW,
      } as unknown as Partial<SyncAction>)

      // Act
      const payload = buildSyncPayload([action])

      // Assert
      expect(payload.movements).toEqual([{ id: 'm1', is_recurring: true }])
      expect(payload.items).toEqual([{ id: 'i1', movement_id: 'm1', name: 'Plan Premium' }])
      expect(payload.item_tags).toEqual([{ item_id: 'i1', tag_id: 't1' }])
    })

    it('aggregates embedded items from several movement actions', () => {
      // Arrange
      const first = buildAction({
        id: 'm1',
        type: 'movement',
        payload: { id: 'm1' },
        items: [{ id: 'i1', movement_id: 'm1' }],
        item_tags: [{ item_id: 'i1', tag_id: 't1' }],
        timestamp: TS_NEW,
      } as unknown as Partial<SyncAction>)
      const second = buildAction({
        id: 'm2',
        type: 'movement',
        payload: { id: 'm2' },
        items: [{ id: 'i2', movement_id: 'm2' }],
        item_tags: [{ item_id: 'i2', tag_id: 't2' }],
        timestamp: TS_NEW,
      } as unknown as Partial<SyncAction>)

      // Act
      const payload = buildSyncPayload([first, second])

      // Assert: both movements' children land in the flattened arrays
      expect(payload.items).toEqual(
        expect.arrayContaining([
          { id: 'i1', movement_id: 'm1' },
          { id: 'i2', movement_id: 'm2' },
        ]),
      )
      expect(payload.items).toHaveLength(2)
      expect(payload.item_tags).toEqual(
        expect.arrayContaining([
          { item_id: 'i1', tag_id: 't1' },
          { item_id: 'i2', tag_id: 't2' },
        ]),
      )
      expect(payload.item_tags).toHaveLength(2)
    })

    it('collapses embedded items by action id, keeping only the newest action', () => {
      // Arrange: same movement id, older carries a stale item, newer wins via dedup
      const older = buildAction({
        id: 'dup',
        type: 'movement',
        payload: { id: 'dup', v: 'old' },
        items: [{ id: 'i-old', movement_id: 'dup' }],
        item_tags: [{ item_id: 'i-old', tag_id: 't1' }],
        timestamp: TS_OLD,
      } as unknown as Partial<SyncAction>)
      const newer = buildAction({
        id: 'dup',
        type: 'movement',
        payload: { id: 'dup', v: 'new' },
        items: [{ id: 'i-new', movement_id: 'dup' }],
        item_tags: [{ item_id: 'i-new', tag_id: 't1' }],
        timestamp: TS_NEW,
      } as unknown as Partial<SyncAction>)

      // Act
      const payload = buildSyncPayload([older, newer])

      // Assert: the stale item/item_tag do not leak through
      expect(payload.movements).toEqual([{ id: 'dup', v: 'new' }])
      expect(payload.items).toEqual([{ id: 'i-new', movement_id: 'dup' }])
      expect(payload.item_tags).toEqual([{ item_id: 'i-new', tag_id: 't1' }])
    })

    it('still emits empty items and item_tags for a movement without embedded children', () => {
      // Arrange: a plain movement action (no items) must not break the new flatten path
      const action = buildAction({
        id: 'm1',
        type: 'movement',
        payload: { id: 'm1' },
        timestamp: TS_NEW,
      })

      // Act
      const payload = buildSyncPayload([action])

      // Assert
      expect(payload.items).toEqual([])
      expect(payload.item_tags).toEqual([])
    })
  })
})
