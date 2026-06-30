import {
  RECURRING_NAMESPACE,
  occurrenceDateISO,
  recurringMovementId,
  recurringItemId,
  advanceDate,
} from './deterministicId'

/**
 * RED spec for the client-side deterministic-id utility (T6.3, risk R6).
 *
 * This module mirrors the backend `deterministic-id.ts` byte-for-byte. The
 * GOLDEN VECTORS below are the dedup contract: if the client and the server
 * ever disagree on a movement/item id, the cron and the lazy-sync would create
 * duplicate rows instead of converging via LWW. The asserts are therefore
 * EXACT (toBe), not shape-based — a single drifted byte must fail this suite.
 *
 * Pure functions, no DOM, no mocks. The module under test does not exist yet,
 * so every import fails until Phase 6 implements `deterministicId.ts`.
 */

// Shared golden inputs — identical to backend/src/common/utils/deterministic-id.spec.ts
const GOLDEN_RULE_ID = '11111111-1111-4111-8111-111111111111'
const GOLDEN_DATE_ISO = '2026-06-15'
const GOLDEN_MOVEMENT_ID = 'e6194e9c-781a-5101-97a5-aa7e3ce882d4'
const GOLDEN_ITEM_ID_0 = 'd15d21bc-55e2-5158-8507-18f4555b6172'

// Shared namespace — changing it would break convergence of already-generated rows
const EXPECTED_NAMESPACE = 'bf55bd9f-f38e-44d5-9daf-1c3882c0d5f6'

describe('deterministicId', () => {
  describe('RECURRING_NAMESPACE', () => {
    it('is the exact shared namespace agreed with the backend', () => {
      // Assert
      expect(RECURRING_NAMESPACE).toBe(EXPECTED_NAMESPACE)
    })
  })

  describe('recurringMovementId — golden vector (R6 dedup contract)', () => {
    it('produces the exact backend movement id for the golden (ruleId, dateISO)', () => {
      // Act
      const id = recurringMovementId(GOLDEN_RULE_ID, GOLDEN_DATE_ISO)

      // Assert
      expect(id).toBe(GOLDEN_MOVEMENT_ID)
    })

    it('is deterministic: identical args yield an identical id', () => {
      // Act
      const first = recurringMovementId(GOLDEN_RULE_ID, GOLDEN_DATE_ISO)
      const second = recurringMovementId(GOLDEN_RULE_ID, GOLDEN_DATE_ISO)

      // Assert
      expect(first).toBe(second)
    })

    it('produces different ids for different occurrence dates of the same rule', () => {
      // Act
      const june = recurringMovementId(GOLDEN_RULE_ID, '2026-06-15')
      const july = recurringMovementId(GOLDEN_RULE_ID, '2026-07-15')

      // Assert
      expect(june).not.toBe(july)
    })
  })

  describe('recurringItemId — golden vector (R6 dedup contract)', () => {
    it('produces the exact backend item id for index 0', () => {
      // Act
      const id = recurringItemId(GOLDEN_RULE_ID, GOLDEN_DATE_ISO, 0)

      // Assert
      expect(id).toBe(GOLDEN_ITEM_ID_0)
    })

    it('is deterministic: identical args yield an identical id', () => {
      // Act
      const first = recurringItemId(GOLDEN_RULE_ID, GOLDEN_DATE_ISO, 0)
      const second = recurringItemId(GOLDEN_RULE_ID, GOLDEN_DATE_ISO, 0)

      // Assert
      expect(first).toBe(second)
    })

    it('produces different ids for different item indexes', () => {
      // Act
      const item0 = recurringItemId(GOLDEN_RULE_ID, GOLDEN_DATE_ISO, 0)
      const item1 = recurringItemId(GOLDEN_RULE_ID, GOLDEN_DATE_ISO, 1)

      // Assert
      expect(item0).not.toBe(item1)
    })

    it('does not collide with the movement id of the same occurrence', () => {
      // Act
      const movementId = recurringMovementId(GOLDEN_RULE_ID, GOLDEN_DATE_ISO)
      const itemId = recurringItemId(GOLDEN_RULE_ID, GOLDEN_DATE_ISO, 0)

      // Assert
      expect(itemId).not.toBe(movementId)
    })
  })

  describe('advanceDate (all arithmetic in UTC)', () => {
    it('advances a weekly rule by exactly 7 days', () => {
      // Arrange
      const start = new Date('2026-06-15T00:00:00.000Z')

      // Act
      const next = advanceDate(start, 'weekly')

      // Assert
      expect(occurrenceDateISO(next)).toBe('2026-06-22')
    })

    it('advances a biweekly rule by exactly 14 days', () => {
      // Arrange
      const start = new Date('2026-06-15T00:00:00.000Z')

      // Act
      const next = advanceDate(start, 'biweekly')

      // Assert
      expect(occurrenceDateISO(next)).toBe('2026-06-29')
    })

    it('advances a monthly rule by exactly one calendar month', () => {
      // Arrange
      const start = new Date('2026-06-15T00:00:00.000Z')

      // Act
      const next = advanceDate(start, 'monthly')

      // Assert
      expect(occurrenceDateISO(next)).toBe('2026-07-15')
    })

    it('normalizes a monthly overflow day via Date.UTC (2026-01-31 -> 2026-03-03)', () => {
      // Arrange: Jan 31 + 1 month overflows February (28 days) into March 3 by JS UTC rules
      const start = new Date('2026-01-31T00:00:00.000Z')

      // Act
      const next = advanceDate(start, 'monthly')

      // Assert
      expect(occurrenceDateISO(next)).toBe('2026-03-03')
    })

    it('does not mutate the input date (immutability)', () => {
      // Arrange
      const start = new Date('2026-06-15T00:00:00.000Z')
      const startMillis = start.getTime()

      // Act
      advanceDate(start, 'weekly')

      // Assert
      expect(start.getTime()).toBe(startMillis)
    })
  })

  describe('occurrenceDateISO (UTC YYYY-MM-DD)', () => {
    it('formats a date as a UTC calendar day, ignoring the time component', () => {
      // Arrange: late-evening UTC must still report the same UTC calendar day
      const date = new Date('2026-06-15T23:59:59.000Z')

      // Act
      const iso = occurrenceDateISO(date)

      // Assert
      expect(iso).toBe('2026-06-15')
    })

    it('uses UTC rather than the host timezone', () => {
      // Arrange: built from explicit UTC parts
      const date = new Date(Date.UTC(2026, 11, 31, 0, 30, 0))

      // Act
      const iso = occurrenceDateISO(date)

      // Assert
      expect(iso).toBe('2026-12-31')
    })
  })
})
