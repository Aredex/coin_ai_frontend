import { jest } from '@jest/globals'
import { act, render } from '@testing-library/react'

const getQueueMock = jest.fn()
const clearQueueMock = jest.fn()
const clearItemsMock = jest.fn()
const enqueueMock = jest.fn()

jest.unstable_mockModule('./useSyncQueue', () => ({
  useSyncQueue: () => ({
    getQueue: getQueueMock,
    clearQueue: clearQueueMock,
    clearItems: clearItemsMock,
    enqueue: enqueueMock,
  }),
}))

const { default: SyncEngine } = await import('./SyncEngine')

function setNavigatorOnLine(value: boolean): void {
  Object.defineProperty(navigator, 'onLine', {
    value,
    configurable: true,
    writable: true,
  })
}

// Lets queued microtasks (the awaited async sync) settle.
async function flushPromises(): Promise<void> {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

describe('SyncEngine', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    getQueueMock.mockResolvedValue([])
    clearQueueMock.mockResolvedValue(undefined)
    clearItemsMock.mockResolvedValue(undefined)
  })

  afterEach(() => {
    setNavigatorOnLine(true)
  })

  it('renders nothing (returns null)', () => {
    setNavigatorOnLine(true)
    const { container } = render(<SyncEngine />)
    expect(container).toBeEmptyDOMElement()
  })

  it('attempts to sync on mount when online but does not clear an empty queue', async () => {
    setNavigatorOnLine(true)
    render(<SyncEngine />)

    await flushPromises()

    expect(getQueueMock).toHaveBeenCalledTimes(1)
    expect(clearItemsMock).not.toHaveBeenCalled()
  })

  it('clears only the sent ids on mount when online and there are pending actions', async () => {
    setNavigatorOnLine(true)
    getQueueMock.mockResolvedValue([
      { id: '1', action: 'upsert', type: 'movement', payload: {}, timestamp: 't' },
    ])
    render(<SyncEngine />)

    await flushPromises()

    expect(getQueueMock).toHaveBeenCalledTimes(1)
    expect(clearItemsMock).toHaveBeenCalledWith(['1'])
  })

  it('does not attempt to sync on mount when offline', async () => {
    setNavigatorOnLine(false)
    render(<SyncEngine />)

    await flushPromises()

    expect(getQueueMock).not.toHaveBeenCalled()
  })

  it('triggers a sync attempt when the online event fires', async () => {
    setNavigatorOnLine(false)
    render(<SyncEngine />)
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
        resolveQueue = resolve
      }),
    )
    render(<SyncEngine />)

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
})
