import { jest } from '@jest/globals'
import { renderHook } from '@testing-library/react'
import type { SyncAction } from '@/types/sync.types'

const getItemMock = jest.fn()
const setItemMock = jest.fn(() => Promise.resolve())

jest.unstable_mockModule('@/lib/storage', () => ({
  syncStore: { getItem: getItemMock, setItem: setItemMock },
  SYNC_QUEUE_KEY: 'sync_queue',
}))

const { useSyncQueue } = await import('./useSyncQueue')
const SYNC_QUEUE_KEY = 'sync_queue'

function buildAction(id: string, payload: unknown = {}): SyncAction {
  return {
    id,
    action: 'upsert',
    type: 'movement',
    payload,
    timestamp: '2026-06-30T00:00:00.000Z',
  }
}

describe('useSyncQueue', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    setItemMock.mockResolvedValue(undefined)
  })

  it('getQueue returns an empty array when the store has no queue', async () => {
    getItemMock.mockResolvedValue(null)
    const { result } = renderHook(() => useSyncQueue())

    await expect(result.current.getQueue()).resolves.toEqual([])
  })

  it('getQueue returns the stored array when items exist', async () => {
    const stored = [buildAction('1'), buildAction('2')]
    getItemMock.mockResolvedValue(stored)
    const { result } = renderHook(() => useSyncQueue())

    await expect(result.current.getQueue()).resolves.toEqual(stored)
  })

  it('enqueue appends the action to an empty queue', async () => {
    getItemMock.mockResolvedValue(null)
    const action = buildAction('1')
    const { result } = renderHook(() => useSyncQueue())

    await result.current.enqueue(action)

    expect(setItemMock).toHaveBeenCalledWith(SYNC_QUEUE_KEY, [action])
  })

  it('enqueue replaces an existing action with the same id (dedup)', async () => {
    const existing = buildAction('1', { amount: 10 })
    const incoming = buildAction('1', { amount: 99 })
    getItemMock.mockResolvedValue([existing])
    const { result } = renderHook(() => useSyncQueue())

    await result.current.enqueue(incoming)

    expect(setItemMock).toHaveBeenCalledWith(SYNC_QUEUE_KEY, [incoming])
  })

  it('enqueue keeps unrelated actions and appends the new one', async () => {
    const other = buildAction('2')
    const incoming = buildAction('1')
    getItemMock.mockResolvedValue([other])
    const { result } = renderHook(() => useSyncQueue())

    await result.current.enqueue(incoming)

    expect(setItemMock).toHaveBeenCalledWith(SYNC_QUEUE_KEY, [other, incoming])
  })

  it('clearQueue stores an empty array', async () => {
    const { result } = renderHook(() => useSyncQueue())

    await result.current.clearQueue()

    expect(setItemMock).toHaveBeenCalledWith(SYNC_QUEUE_KEY, [])
  })

  describe('clearItems', () => {
    it('removes only the actions whose ids are in the list', async () => {
      const actions = [buildAction('1'), buildAction('2'), buildAction('3')]
      getItemMock.mockResolvedValue(actions)
      const { result } = renderHook(() => useSyncQueue())

      await result.current.clearItems(['1', '3'])

      expect(setItemMock).toHaveBeenCalledWith(SYNC_QUEUE_KEY, [buildAction('2')])
    })

    it('is a no-op (keeps all) when no ids match', async () => {
      const actions = [buildAction('1')]
      getItemMock.mockResolvedValue(actions)
      const { result } = renderHook(() => useSyncQueue())

      await result.current.clearItems(['nonexistent'])

      expect(setItemMock).toHaveBeenCalledWith(SYNC_QUEUE_KEY, [buildAction('1')])
    })

    it('stores an empty array when all ids are cleared', async () => {
      const actions = [buildAction('a'), buildAction('b')]
      getItemMock.mockResolvedValue(actions)
      const { result } = renderHook(() => useSyncQueue())

      await result.current.clearItems(['a', 'b'])

      expect(setItemMock).toHaveBeenCalledWith(SYNC_QUEUE_KEY, [])
    })

    it('handles an empty queue without throwing', async () => {
      getItemMock.mockResolvedValue(null)
      const { result } = renderHook(() => useSyncQueue())

      await expect(result.current.clearItems(['1'])).resolves.toBeUndefined()
      expect(setItemMock).toHaveBeenCalledWith(SYNC_QUEUE_KEY, [])
    })
  })
})
