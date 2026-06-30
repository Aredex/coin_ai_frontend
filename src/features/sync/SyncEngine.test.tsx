import { jest } from '@jest/globals'
import { act, render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { QUERY_KEYS } from '@/constants/queryKeys'

/**
 * Spec for SyncEngine. The component now:
 *  - builds a payload from the sync queue and POSTs it to /api/sync,
 *  - clears only the sent ids AND invalidates queries — but only on POST success,
 *  - leaves the queue intact when the POST rejects (retried on the next online event).
 *
 * useSyncQueue and @/lib/api are mocked via jest.unstable_mockModule (ESM mode).
 * Because SyncEngine calls useQueryClient(), every render is wrapped in a real
 * QueryClientProvider whose invalidateQueries is spied on.
 */

const getQueueMock = jest.fn()
const clearQueueMock = jest.fn()
const clearItemsMock = jest.fn()
const enqueueMock = jest.fn()
const postMock = jest.fn()

jest.unstable_mockModule('./useSyncQueue', () => ({
  useSyncQueue: () => ({
    getQueue: getQueueMock,
    clearQueue: clearQueueMock,
    clearItems: clearItemsMock,
    enqueue: enqueueMock,
  }),
}))

jest.unstable_mockModule('@/lib/api', () => ({
  api: { post: postMock },
}))

const { default: SyncEngine } = await import('./SyncEngine')

function setNavigatorOnLine(value: boolean): void {
  Object.defineProperty(navigator, 'onLine', {
    value,
    configurable: true,
    writable: true,
  })
}

// Renders SyncEngine inside a fresh QueryClientProvider and exposes a spy on
// the client's invalidateQueries so assertions can observe invalidation.
function renderEngine() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const invalidateSpy = jest.spyOn(queryClient, 'invalidateQueries')
  const utils = render(
    <QueryClientProvider client={queryClient}>
      <SyncEngine />
    </QueryClientProvider>,
  )
  return { ...utils, invalidateSpy }
}

// Lets the awaited async sync chain (getQueue → post → clearItems → invalidate)
// settle across several microtask ticks.
async function flushPromises(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 6; i += 1) {
      await Promise.resolve()
    }
  })
}

const movementAction = {
  id: '1',
  action: 'upsert' as const,
  type: 'movement' as const,
  payload: { id: '1', total_amount: 10 },
  timestamp: '2026-06-30T00:00:00.000Z',
}

describe('SyncEngine', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    getQueueMock.mockResolvedValue([])
    clearQueueMock.mockResolvedValue(undefined)
    clearItemsMock.mockResolvedValue(undefined)
    postMock.mockResolvedValue({
      data: { success: true, data: { synced_ids: {} } },
    })
  })

  afterEach(() => {
    setNavigatorOnLine(true)
  })

  it('renders nothing (returns null)', () => {
    setNavigatorOnLine(true)
    const { container } = renderEngine()
    expect(container).toBeEmptyDOMElement()
  })

  it('attempts to sync on mount when online but does not POST or clear an empty queue', async () => {
    setNavigatorOnLine(true)
    renderEngine()

    await flushPromises()

    expect(getQueueMock).toHaveBeenCalledTimes(1)
    expect(postMock).not.toHaveBeenCalled()
    expect(clearItemsMock).not.toHaveBeenCalled()
  })

  it('does not attempt to sync on mount when offline', async () => {
    setNavigatorOnLine(false)
    renderEngine()

    await flushPromises()

    expect(getQueueMock).not.toHaveBeenCalled()
  })

  it('triggers a sync attempt when the online event fires', async () => {
    setNavigatorOnLine(false)
    renderEngine()
    await flushPromises()
    expect(getQueueMock).not.toHaveBeenCalled()

    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    await flushPromises()

    expect(getQueueMock).toHaveBeenCalledTimes(1)
  })

  it('does not double-sync when two online events fire back to back', async () => {
    setNavigatorOnLine(false)
    // Keep the first sync in-flight so the isSyncing guard is exercised.
    let resolveQueue: (value: unknown[]) => void = () => {}
    getQueueMock.mockReturnValue(
      new Promise((resolve) => {
        resolveQueue = resolve as (value: unknown[]) => void
      }),
    )
    renderEngine()

    act(() => {
      window.dispatchEvent(new Event('online'))
      window.dispatchEvent(new Event('online'))
    })

    expect(getQueueMock).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveQueue([])
      await Promise.resolve()
    })
  })

  describe('with pending actions and a successful POST', () => {
    it('POSTs the built payload to /api/sync with the queued movement', async () => {
      setNavigatorOnLine(true)
      getQueueMock.mockResolvedValue([movementAction])
      renderEngine()

      await flushPromises()

      expect(postMock).toHaveBeenCalledTimes(1)
      expect(postMock).toHaveBeenCalledWith(
        '/api/sync',
        expect.objectContaining({
          movements: [{ id: '1', total_amount: 10 }],
          items: [],
          tags: [],
          item_tags: [],
          recurring_rules: [],
        }),
      )
    })

    it('clears only the sent ids after the POST resolves', async () => {
      setNavigatorOnLine(true)
      getQueueMock.mockResolvedValue([movementAction])
      renderEngine()

      await flushPromises()

      expect(clearItemsMock).toHaveBeenCalledWith(['1'])
    })

    it('invalidates the movements and tags queries after the POST resolves', async () => {
      setNavigatorOnLine(true)
      getQueueMock.mockResolvedValue([movementAction])
      const { invalidateSpy } = renderEngine()

      await flushPromises()

      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: QUERY_KEYS.movements })
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: QUERY_KEYS.tags })
    })
  })

  describe('when the POST fails', () => {
    it('does not clear the queue nor invalidate queries (the batch is retried later)', async () => {
      setNavigatorOnLine(true)
      getQueueMock.mockResolvedValue([movementAction])
      postMock.mockRejectedValue(new Error('network down'))
      // safeSync logs the failure; silence it to keep the test output clean.
      const consoleErrorSpy = jest
        .spyOn(console, 'error')
        .mockImplementation(() => undefined)

      const { invalidateSpy } = renderEngine()

      await flushPromises()

      expect(postMock).toHaveBeenCalledTimes(1)
      expect(clearItemsMock).not.toHaveBeenCalled()
      expect(invalidateSpy).not.toHaveBeenCalled()

      consoleErrorSpy.mockRestore()
    })
  })
})
