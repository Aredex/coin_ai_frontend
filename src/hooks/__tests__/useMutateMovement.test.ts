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
  window.dispatchEvent(new Event(value ? 'online' : 'offline'))
}

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      // Espeja la config real de App.tsx (D2 / CRIT-02): sin esto, TanStack
      // Query v5 usa networkMode: 'online' por defecto en mutations, lo que
      // pausa mutationFn mientras onlineManager reporte offline.
      mutations: { retry: false, networkMode: 'offlineFirst' },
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
      const { wrapper } = createWrapper()
      const { result } = renderHook(() => useMutateMovement(), { wrapper })
      // El QueryClient recién se monta (y por lo tanto onlineManager recién
      // registra sus listeners de window) al renderizar el hook. Disparar el
      // evento 'offline' ANTES de este punto sería un no-op silencioso.
      setNavigatorOnLine(false)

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
      const { wrapper } = createWrapper()
      const { result } = renderHook(() => useMutateMovement(), { wrapper })
      setNavigatorOnLine(false)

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

  describe('updateMovement — HIST-11 ítem fantasma (D5)', () => {
    it('no genera un ítem sintético adicional cuando el movimiento ya tiene ítems reales', async () => {
      setNavigatorOnLine(true)
      const { wrapper } = createWrapper()
      const { result } = renderHook(() => useMutateMovement(), { wrapper })

      // Simula lo que ManualEntryPage manda tras el fix: defaultValues.items
      // cargado con los ítems reales del movimiento existente.
      const dataWithItems: MovementFormData = {
        ...sampleFormData,
        items: [
          { name: 'Café', price: 3.5, quantity: 1 },
          { name: 'Medialuna', price: 2, quantity: 2 },
        ],
      }

      await act(async () => {
        await result.current.updateMovement({ id: 'movement-1', data: dataWithItems })
      })

      const savedMovement = setItemMock.mock.calls[0][1] as {
        items: Array<{ name: string; price: number; quantity: number }>
      }
      // Exactamente los 2 ítems reales, sin un tercer ítem sintético
      // mezclado (el bug HIST-11 agregaba uno con name === description).
      expect(savedMovement.items).toHaveLength(2)
      expect(savedMovement.items.map((i) => i.name)).toEqual(['Café', 'Medialuna'])
      expect(savedMovement.items.some((i) => i.name === dataWithItems.description)).toBe(false)
    })

    it('sigue creando un ítem sintético cuando el movimiento no tiene ítems propios (gasto rápido)', async () => {
      setNavigatorOnLine(true)
      const { wrapper } = createWrapper()
      const { result } = renderHook(() => useMutateMovement(), { wrapper })

      // sampleFormData no trae `items` — caso "gasto rápido" genuino, el
      // ítem sintético sigue siendo necesario para poder adjuntar tags
      // (ItemTag requiere item_id).
      await act(async () => {
        await result.current.updateMovement({ id: 'movement-2', data: sampleFormData })
      })

      const savedMovement = setItemMock.mock.calls[0][1] as {
        items: Array<{ name: string; price: number; quantity: number }>
      }
      expect(savedMovement.items).toHaveLength(1)
      expect(savedMovement.items[0]).toEqual(
        expect.objectContaining({
          name: sampleFormData.description,
          price: sampleFormData.totalAmount,
          quantity: 1,
        }),
      )
    })
  })

  describe('D6 — invalidación de queries antes de resolver la mutación', () => {
    it('createMovement espera invalidateQueries antes de resolver', async () => {
      setNavigatorOnLine(true)
      const { queryClient, wrapper } = createWrapper()
      let invalidateSettled = false
      jest.spyOn(queryClient, 'invalidateQueries').mockImplementation(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20))
        invalidateSettled = true
      })

      const { result } = renderHook(() => useMutateMovement(), { wrapper })

      await act(async () => {
        await result.current.createMovement(sampleFormData)
      })

      expect(invalidateSettled).toBe(true)
    })

    it('updateMovement espera invalidateQueries antes de resolver', async () => {
      setNavigatorOnLine(true)
      const { queryClient, wrapper } = createWrapper()
      let invalidateSettled = false
      jest.spyOn(queryClient, 'invalidateQueries').mockImplementation(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20))
        invalidateSettled = true
      })

      const { result } = renderHook(() => useMutateMovement(), { wrapper })

      await act(async () => {
        await result.current.updateMovement({ id: 'movement-3', data: sampleFormData })
      })

      expect(invalidateSettled).toBe(true)
    })

    it('deleteMovement espera invalidateQueries antes de resolver', async () => {
      setNavigatorOnLine(true)
      const { queryClient, wrapper } = createWrapper()
      let invalidateSettled = false
      jest.spyOn(queryClient, 'invalidateQueries').mockImplementation(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20))
        invalidateSettled = true
      })

      const { result } = renderHook(() => useMutateMovement(), { wrapper })

      await act(async () => {
        await result.current.deleteMovement('movement-4')
      })

      expect(invalidateSettled).toBe(true)
    })
  })
})
