import { jest } from '@jest/globals'
import { renderHook, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import React from 'react'
import type { MovementFormData } from '@/schemas/movement.schema'

// --- Mocks (deben declararse ANTES de los imports dinámicos) ---
const postMock = jest.fn()
const setItemMock = jest.fn()
const removeItemMock = jest.fn()
const enqueueMock = jest.fn()

jest.unstable_mockModule('@/lib/api', () => ({
  api: { post: postMock },
}))

jest.unstable_mockModule('@/lib/storage', () => ({
  movementsStore: {
    setItem: setItemMock,
    getItem: jest.fn(),
    removeItem: removeItemMock,
  },
  tagsStore: { setItem: jest.fn(), getItem: jest.fn(), removeItem: jest.fn() },
  userStore: { setItem: jest.fn(), getItem: jest.fn() },
  syncStore: { setItem: jest.fn(), getItem: jest.fn() },
  recurringStore: { setItem: jest.fn(), getItem: jest.fn() },
  SYNC_QUEUE_KEY: 'sync_queue',
}))

jest.unstable_mockModule('@/features/sync/useSyncQueue', () => ({
  useSyncQueue: () => ({
    enqueue: enqueueMock,
    getQueue: jest.fn(),
    clearQueue: jest.fn(),
    clearItems: jest.fn(),
  }),
}))

jest.unstable_mockModule('@/features/sync/buildSyncPayload', () => ({
  buildSyncPayload: (actions: unknown[]) => ({
    movements: actions
      .filter((a: unknown) => (a as { type: string }).type === 'movement')
      .map((a: unknown) => (a as { payload: unknown }).payload),
    items: [],
    tags: [],
    item_tags: [],
    recurring_rules: [],
  }),
}))

jest.unstable_mockModule('uuid', () => ({
  v4: jest.fn(() => 'test-uuid-abc123'),
}))

// Importación dinámica DESPUÉS de los mocks
const { useMutateMovement } = await import('../useMutateMovement')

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
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })
  const wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children)
  return { queryClient, wrapper }
}

const sampleFormData: MovementFormData = {
  type: 'expense',
  totalAmount: 25.5,
  description: 'Café en la mañana',
  date: '2026-06-30',
  tagIds: ['tag-1'],
  isRecurring: false,
}

// --- Tests ---
describe('useMutateMovement', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    setItemMock.mockResolvedValue(undefined)
    removeItemMock.mockResolvedValue(undefined)
    enqueueMock.mockResolvedValue(undefined)
    postMock.mockResolvedValue({ data: { success: true } })
  })

  afterEach(() => {
    setNavigatorOnLine(true)
  })

  describe('createMovement — online', () => {
    it('llama api.post /api/sync con el payload del movimiento cuando está online', async () => {
      setNavigatorOnLine(true)
      const { wrapper } = createWrapper()
      const { result } = renderHook(() => useMutateMovement(), { wrapper })

      await act(async () => {
        await result.current.createMovement(sampleFormData)
      })

      expect(postMock).toHaveBeenCalledTimes(1)
      expect(postMock).toHaveBeenCalledWith(
        '/api/sync',
        expect.objectContaining({
          movements: expect.arrayContaining([
            expect.objectContaining({
              id: 'test-uuid-abc123',
              type: 'expense',
              total_amount: 25.5,
              is_recurring: false,
            }),
          ]),
        }),
      )
    })

    it('escribe el movimiento en movementsStore (IndexedDB) antes de sincronizar', async () => {
      setNavigatorOnLine(true)
      const { wrapper } = createWrapper()
      const { result } = renderHook(() => useMutateMovement(), { wrapper })

      await act(async () => {
        await result.current.createMovement(sampleFormData)
      })

      expect(setItemMock).toHaveBeenCalledWith(
        'test-uuid-abc123',
        expect.objectContaining({
          id: 'test-uuid-abc123',
          type: 'expense',
          totalAmount: 25.5,
          isRecurring: false,
        }),
      )
    })
  })

  describe('createMovement — offline', () => {
    it('encola en syncStore y NO llama api.post cuando está offline', async () => {
      setNavigatorOnLine(false)
      const { wrapper } = createWrapper()
      const { result } = renderHook(() => useMutateMovement(), { wrapper })

      await act(async () => {
        await result.current.createMovement(sampleFormData)
      })

      expect(postMock).not.toHaveBeenCalled()
      expect(enqueueMock).toHaveBeenCalledTimes(1)
      expect(enqueueMock).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'test-uuid-abc123',
          action: 'upsert',
          type: 'movement',
          payload: expect.objectContaining({
            id: 'test-uuid-abc123',
            total_amount: 25.5,
          }),
        }),
      )
    })

    it('sigue escribiendo en movementsStore aunque esté offline', async () => {
      setNavigatorOnLine(false)
      const { wrapper } = createWrapper()
      const { result } = renderHook(() => useMutateMovement(), { wrapper })

      await act(async () => {
        await result.current.createMovement(sampleFormData)
      })

      expect(setItemMock).toHaveBeenCalledTimes(1)
    })
  })

  describe('createMovement — rollback en error', () => {
    it('revierte el cache al estado anterior cuando api.post falla', async () => {
      setNavigatorOnLine(true)
      postMock.mockRejectedValue(new Error('Network error'))

      const { queryClient, wrapper } = createWrapper()

      // Estado inicial del cache
      const initialCacheData = {
        success: true,
        data: [
          {
            id: 'existing-movement-1',
            type: 'expense',
            description: 'Compra anterior',
            totalAmount: 100,
            date: '2026-06-29T00:00:00.000Z',
            isRecurring: false,
            updatedAt: '2026-06-29T00:00:00.000Z',
            items: [],
          },
        ],
        meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
      }
      queryClient.setQueryData(['movements'], initialCacheData)

      const { result } = renderHook(() => useMutateMovement(), { wrapper })

      await act(async () => {
        try {
          await result.current.createMovement(sampleFormData)
        } catch {
          // error esperado
        }
      })

      const currentCache = queryClient.getQueryData(['movements'])
      expect(currentCache).toEqual(initialCacheData)
    })
  })
})
