import { jest } from '@jest/globals'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import React from 'react'
import type { Movement } from '@/types/movement.types'
import type { PaginatedResponse } from '@/types/api.types'

/**
 * useMovements en modo offline-first.
 *
 * Con `networkMode: 'offlineFirst'`, el queryFn corre aunque navigator.onLine
 * sea false. Cuando está offline debe hidratar desde movementsStore (IndexedDB)
 * sin tocar la red; cuando está online debe pedir a la API y cachear el resultado.
 *
 * `@/lib/api` expone el named export `api` (no default).
 */

const getMock = jest.fn()
const storeGetItemMock = jest.fn()
const storeSetItemMock = jest.fn(() => Promise.resolve())

jest.unstable_mockModule('@/lib/api', () => ({
  api: { get: getMock, post: jest.fn() },
}))

jest.unstable_mockModule('@/lib/storage', () => ({
  movementsStore: {
    getItem: storeGetItemMock,
    setItem: storeSetItemMock,
  },
  syncStore: { getItem: jest.fn(), setItem: jest.fn() },
  tagsStore: { getItem: jest.fn(), setItem: jest.fn() },
  userStore: { getItem: jest.fn(), setItem: jest.fn() },
  recurringStore: { getItem: jest.fn(), setItem: jest.fn() },
  SYNC_QUEUE_KEY: 'sync_queue',
}))

const { useMovements } = await import('../useMovements')

// --- Helpers ---
function setNavigatorOnLine(value: boolean): void {
  Object.defineProperty(navigator, 'onLine', {
    value,
    configurable: true,
    writable: true,
  })
}

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children)
  return { wrapper }
}

const cachedResponse: PaginatedResponse<Movement> = {
  success: true,
  data: [
    {
      id: 'cached-movement-1',
      type: 'expense',
      description: 'Compra desde cache',
      totalAmount: 50,
      date: '2026-06-29T00:00:00.000Z',
      isRecurring: false,
      updatedAt: '2026-06-29T00:00:00.000Z',
      items: [],
    },
  ],
  meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
}

beforeEach(() => {
  jest.clearAllMocks()
  storeSetItemMock.mockResolvedValue(undefined)
})

afterEach(() => {
  setNavigatorOnLine(true)
})

describe('useMovements (offline-first)', () => {
  it('hydrates from movementsStore when offline', async () => {
    setNavigatorOnLine(false)
    storeGetItemMock.mockResolvedValue(cachedResponse)
    const { wrapper } = createWrapper()

    const { result } = renderHook(() => useMovements(), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(result.current.data).toEqual(cachedResponse)
    // Offline: nunca llama a la API; lee de IndexedDB.
    expect(getMock).not.toHaveBeenCalled()
    expect(storeGetItemMock).toHaveBeenCalledTimes(1)
  })

  it('calls API when online and cache is stale', async () => {
    setNavigatorOnLine(true)
    getMock.mockResolvedValue({ data: cachedResponse })
    const { wrapper } = createWrapper()

    const { result } = renderHook(() => useMovements(), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(getMock).toHaveBeenCalledTimes(1)
    const [url] = getMock.mock.calls[0] as [string]
    expect(url).toContain('/api/movements')
    expect(url).toContain('page=1')
    expect(url).toContain('limit=20')
    // El resultado de red se persiste en IndexedDB para uso offline posterior.
    expect(storeSetItemMock).toHaveBeenCalledTimes(1)
    expect(result.current.data).toEqual(cachedResponse)
  })

  it('falls back to movementsStore when online but the request fails (backend down)', async () => {
    // navigator.onLine === true, pero el backend está caído (SESS-02): el fetch
    // real rechaza y debe caer a la caché local en vez de propagar el error.
    setNavigatorOnLine(true)
    getMock.mockRejectedValue(new Error('Network Error'))
    storeGetItemMock.mockResolvedValue(cachedResponse)
    const { wrapper } = createWrapper()

    const { result } = renderHook(() => useMovements(), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(getMock).toHaveBeenCalledTimes(1)
    expect(storeGetItemMock).toHaveBeenCalledTimes(1)
    expect(result.current.data).toEqual(cachedResponse)
  })

  it('propagates the error when online, the request fails, and there is no cache', async () => {
    setNavigatorOnLine(true)
    getMock.mockRejectedValue(new Error('Network Error'))
    storeGetItemMock.mockResolvedValue(null)
    const { wrapper } = createWrapper()

    const { result } = renderHook(() => useMovements(), { wrapper })

    await waitFor(() => expect(result.current.isError).toBe(true))

    expect(getMock).toHaveBeenCalledTimes(1)
    expect(storeGetItemMock).toHaveBeenCalledTimes(1)
  })
})
