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
})
