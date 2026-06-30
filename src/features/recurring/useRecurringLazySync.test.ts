import { jest } from '@jest/globals'
import { act, renderHook } from '@testing-library/react'

/**
 * RED spec for the lazy-sync hook (T6.3).
 *
 * On a Supabase `SIGNED_IN` event the hook must:
 *   1. read the active rules from recurringStore,
 *   2. read the `last_recurring_sync_date` watermark from userStore,
 *   3. call buildRecurringMovements(rules, watermark, now),
 *   4. enqueue every produced occurrence via useSyncQueue().enqueue,
 *   5. persist each movement in movementsStore for offline display,
 *   6. advance `last_recurring_sync_date` in userStore.
 * No rules, or no due occurrences, must be a no-op (nothing enqueued/persisted).
 *
 * Every collaborator is mocked via jest.unstable_mockModule (ESM mode). The hook
 * module itself is imported dynamically and does not exist yet — RED.
 */

// --- storage mocks ---------------------------------------------------------
const recurringGetItem = jest.fn()
const userGetItem = jest.fn()
const userSetItem = jest.fn()
const movementsSetItem = jest.fn()

jest.unstable_mockModule('@/lib/storage', () => ({
  recurringStore: { getItem: recurringGetItem },
  userStore: { getItem: userGetItem, setItem: userSetItem },
  movementsStore: { setItem: movementsSetItem },
  tagsStore: {},
  syncStore: {},
  SYNC_QUEUE_KEY: 'sync_queue',
}))

// --- sync queue mock -------------------------------------------------------
const enqueueMock = jest.fn()
jest.unstable_mockModule('@/features/sync/useSyncQueue', () => ({
  useSyncQueue: () => ({
    enqueue: enqueueMock,
    getQueue: jest.fn(),
    clearQueue: jest.fn(),
    clearItems: jest.fn(),
  }),
}))

// --- generator mock (logic covered by buildRecurringMovements.test.ts) -----
const buildRecurringMovementsMock = jest.fn()
jest.unstable_mockModule('./buildRecurringMovements', () => ({
  buildRecurringMovements: buildRecurringMovementsMock,
}))

// --- supabase mock: capture the auth callback so tests can drive events -----
let authCallback: ((event: string, session: unknown) => void) | undefined
const unsubscribeMock = jest.fn()
const onAuthStateChangeMock = jest.fn((cb: (event: string, session: unknown) => void) => {
  authCallback = cb
  return { data: { subscription: { unsubscribe: unsubscribeMock } } }
})

jest.unstable_mockModule('@/lib/supabase', () => ({
  supabase: { auth: { onAuthStateChange: onAuthStateChangeMock } },
}))

const { useRecurringLazySync } = await import('./useRecurringLazySync')

const SESSION = { user: { id: 'user-1' } }
const WATERMARK = '2026-06-20T00:00:00.000Z'

const RULES = [
  { id: 'rule-1', executionType: 'auto', frequency: 'weekly', nextExecutionDate: '2026-06-09', deletedAt: null },
]

function makeOccurrence(id: string) {
  return {
    id,
    action: 'upsert' as const,
    type: 'movement' as const,
    timestamp: '2026-06-30T00:00:00.000Z',
    payload: { id, description: 'Netflix', total_amount: 15.99, is_recurring: true },
    items: [{ id: `${id}-item-0`, movement_id: id, name: 'Plan Premium', price: 15.99, quantity: 1 }],
    item_tags: [{ item_id: `${id}-item-0`, tag_id: 'tag-uuid-1' }],
  }
}

async function flushPromises(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 6; i += 1) {
      await Promise.resolve()
    }
  })
}

async function fireSignedIn(): Promise<void> {
  await act(async () => {
    authCallback?.('SIGNED_IN', SESSION)
    await Promise.resolve()
  })
  await flushPromises()
}

describe('useRecurringLazySync', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    authCallback = undefined
    recurringGetItem.mockReset()
    userGetItem.mockReset()
    userSetItem.mockReset()
    movementsSetItem.mockReset()
    enqueueMock.mockReset()
    buildRecurringMovementsMock.mockReset()

    recurringGetItem.mockResolvedValue(RULES)
    userGetItem.mockResolvedValue(WATERMARK)
    userSetItem.mockResolvedValue(undefined)
    movementsSetItem.mockResolvedValue(undefined)
    enqueueMock.mockResolvedValue(undefined)
    buildRecurringMovementsMock.mockReturnValue([])
  })

  it('subscribes to auth state changes on mount', () => {
    // Act
    renderHook(() => useRecurringLazySync())

    // Assert
    expect(onAuthStateChangeMock).toHaveBeenCalledTimes(1)
  })

  it('unsubscribes on unmount', () => {
    // Arrange
    const { unmount } = renderHook(() => useRecurringLazySync())

    // Act
    unmount()

    // Assert
    expect(unsubscribeMock).toHaveBeenCalledTimes(1)
  })

  describe('on SIGNED_IN with due occurrences', () => {
    it('reads rules from recurringStore and the watermark from userStore', async () => {
      // Arrange
      buildRecurringMovementsMock.mockReturnValue([makeOccurrence('mov-1')])
      renderHook(() => useRecurringLazySync())

      // Act
      await fireSignedIn()

      // Assert
      expect(recurringGetItem).toHaveBeenCalled()
      expect(userGetItem).toHaveBeenCalledWith('last_recurring_sync_date')
    })

    it('feeds the rules and watermark into buildRecurringMovements', async () => {
      // Arrange
      buildRecurringMovementsMock.mockReturnValue([makeOccurrence('mov-1')])
      renderHook(() => useRecurringLazySync())

      // Act
      await fireSignedIn()

      // Assert
      expect(buildRecurringMovementsMock).toHaveBeenCalledWith(RULES, WATERMARK, expect.any(Date))
    })

    it('enqueues every produced occurrence', async () => {
      // Arrange
      const occA = makeOccurrence('mov-A')
      const occB = makeOccurrence('mov-B')
      buildRecurringMovementsMock.mockReturnValue([occA, occB])
      renderHook(() => useRecurringLazySync())

      // Act
      await fireSignedIn()

      // Assert
      expect(enqueueMock).toHaveBeenCalledTimes(2)
      expect(enqueueMock).toHaveBeenCalledWith(occA)
      expect(enqueueMock).toHaveBeenCalledWith(occB)
    })

    it('persists each movement in movementsStore for offline display', async () => {
      // Arrange
      buildRecurringMovementsMock.mockReturnValue([makeOccurrence('mov-1')])
      renderHook(() => useRecurringLazySync())

      // Act
      await fireSignedIn()

      // Assert: keyed by the movement id
      expect(movementsSetItem).toHaveBeenCalledWith('mov-1', expect.anything())
    })

    it('advances the last_recurring_sync_date watermark in userStore', async () => {
      // Arrange
      buildRecurringMovementsMock.mockReturnValue([makeOccurrence('mov-1')])
      renderHook(() => useRecurringLazySync())

      // Act
      await fireSignedIn()

      // Assert
      expect(userSetItem).toHaveBeenCalledWith('last_recurring_sync_date', expect.anything())
    })
  })

  describe('no-op paths', () => {
    it('does nothing when there are no rules', async () => {
      // Arrange
      recurringGetItem.mockResolvedValue([])
      renderHook(() => useRecurringLazySync())

      // Act
      await fireSignedIn()

      // Assert
      expect(enqueueMock).not.toHaveBeenCalled()
      expect(movementsSetItem).not.toHaveBeenCalled()
    })

    it('enqueues and persists nothing when no occurrence is due', async () => {
      // Arrange: rules exist but the generator returns no occurrences
      buildRecurringMovementsMock.mockReturnValue([])
      renderHook(() => useRecurringLazySync())

      // Act
      await fireSignedIn()

      // Assert
      expect(enqueueMock).not.toHaveBeenCalled()
      expect(movementsSetItem).not.toHaveBeenCalled()
    })

    it('ignores non SIGNED_IN auth events', async () => {
      // Arrange
      buildRecurringMovementsMock.mockReturnValue([makeOccurrence('mov-1')])
      renderHook(() => useRecurringLazySync())

      // Act
      await act(async () => {
        authCallback?.('SIGNED_OUT', null)
        await Promise.resolve()
      })
      await flushPromises()

      // Assert
      expect(recurringGetItem).not.toHaveBeenCalled()
      expect(enqueueMock).not.toHaveBeenCalled()
    })
  })
})
