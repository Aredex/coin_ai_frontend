import { jest } from '@jest/globals'
import { renderHook, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import React from 'react'
import type { MovementFormData } from '@/schemas/movement.schema'
import type { RecurringRuleWirePayload } from '../useMutateMovement'

// --- Mocks (deben declararse ANTES de los imports dinámicos) ---
const postMock = jest.fn()
const setItemMock = jest.fn()
const getItemMock = jest.fn()
const removeItemMock = jest.fn()
const keysMock = jest.fn()
const enqueueMock = jest.fn()

jest.unstable_mockModule('@/lib/api', () => ({
  api: { post: postMock },
}))

jest.unstable_mockModule('@/lib/storage', () => ({
  movementsStore: {
    setItem: setItemMock,
    getItem: getItemMock,
    removeItem: removeItemMock,
    keys: keysMock,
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
    recurring_rules: actions
      .filter((a: unknown) => (a as { type: string }).type === 'recurring_rule')
      .map((a: unknown) => (a as { payload: unknown }).payload),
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
    getItemMock.mockResolvedValue(null)
    removeItemMock.mockResolvedValue(undefined)
    keysMock.mockResolvedValue([])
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

    it('T9.10: envía recurring_rule_id: null cuando el movimiento no es recurrente', async () => {
      setNavigatorOnLine(true)
      const { wrapper } = createWrapper()
      const { result } = renderHook(() => useMutateMovement(), { wrapper })

      await act(async () => {
        await result.current.createMovement(sampleFormData)
      })

      expect(postMock).toHaveBeenCalledWith(
        '/api/sync',
        expect.objectContaining({
          movements: expect.arrayContaining([
            expect.objectContaining({ recurring_rule_id: null }),
          ]),
        }),
      )
    })

    it('T9.10: envía el recurring_rule_id provisto por ManualEntryPage cuando el movimiento es recurrente', async () => {
      setNavigatorOnLine(true)
      const { wrapper } = createWrapper()
      const { result } = renderHook(() => useMutateMovement(), { wrapper })

      const recurringFormData: MovementFormData = {
        ...sampleFormData,
        isRecurring: true,
        frequency: 'monthly',
        recurringRuleId: 'rule-abc',
      }

      await act(async () => {
        await result.current.createMovement(recurringFormData)
      })

      expect(postMock).toHaveBeenCalledWith(
        '/api/sync',
        expect.objectContaining({
          movements: expect.arrayContaining([
            expect.objectContaining({ recurring_rule_id: 'rule-abc' }),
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

  describe('createMovement — encolado de RecurringRule (bug fix)', () => {
    const sampleRecurringRule: RecurringRuleWirePayload = {
      id: 'rule-abc',
      movement_template: {
        type: 'expense',
        description: 'Renta',
        total_amount: 500,
        items: [{ name: 'Renta', price: 500, quantity: 1, tags: ['tag-1'] }],
      },
      frequency: 'monthly',
      execution_type: 'auto',
      next_execution_date: '2026-08-01',
      updated_at: '2026-07-01T00:00:00.000Z',
    }

    it('online: envía la RecurringRule y el movimiento en el mismo POST /api/sync, con la regla primero', async () => {
      setNavigatorOnLine(true)
      const { wrapper } = createWrapper()
      const { result } = renderHook(() => useMutateMovement(), { wrapper })

      await act(async () => {
        await result.current.createMovement(sampleFormData, sampleRecurringRule)
      })

      // Un único POST — la regla y el movimiento viajan en el mismo batch.
      expect(postMock).toHaveBeenCalledTimes(1)
      expect(postMock).toHaveBeenCalledWith(
        '/api/sync',
        expect.objectContaining({
          recurring_rules: expect.arrayContaining([
            expect.objectContaining({ id: 'rule-abc', frequency: 'monthly' }),
          ]),
          movements: expect.arrayContaining([
            expect.objectContaining({ id: 'test-uuid-abc123' }),
          ]),
        }),
      )
    })

    it('offline: encola la RecurringRule ANTES que el movimiento', async () => {
      const { wrapper } = createWrapper()
      const { result } = renderHook(() => useMutateMovement(), { wrapper })
      setNavigatorOnLine(false)

      await act(async () => {
        await result.current.createMovement(sampleFormData, sampleRecurringRule)
      })

      expect(postMock).not.toHaveBeenCalled()
      expect(enqueueMock).toHaveBeenCalledTimes(2)
      expect(enqueueMock.mock.calls[0][0]).toEqual(
        expect.objectContaining({ type: 'recurring_rule', id: 'rule-abc' }),
      )
      expect(enqueueMock.mock.calls[1][0]).toEqual(
        expect.objectContaining({ type: 'movement', id: 'test-uuid-abc123' }),
      )
    })

    it('no envía recurring_rules cuando no se provee una RecurringRule (movimiento no recurrente)', async () => {
      setNavigatorOnLine(true)
      const { wrapper } = createWrapper()
      const { result } = renderHook(() => useMutateMovement(), { wrapper })

      await act(async () => {
        await result.current.createMovement(sampleFormData)
      })

      expect(postMock).toHaveBeenCalledWith(
        '/api/sync',
        expect.objectContaining({ recurring_rules: [] }),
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

  describe('createMovement — T9.6 inserción optimista en memoria', () => {
    it('inserta el movimiento nuevo en todas las páginas cacheadas antes de que la red resuelva', async () => {
      setNavigatorOnLine(true)
      const { queryClient, wrapper } = createWrapper()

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

      // Captura el estado del cache justo cuando mutationFn llega a la
      // llamada de red: si onMutate ya insertó el movimiento de forma
      // optimista, debe reflejarse acá, antes de que el POST resuelva.
      let cacheDuringMutation: typeof initialCacheData | undefined
      postMock.mockImplementation(async () => {
        cacheDuringMutation = queryClient.getQueryData(['movements']) as typeof initialCacheData
        return { data: { success: true } }
      })

      const { result } = renderHook(() => useMutateMovement(), { wrapper })

      await act(async () => {
        await result.current.createMovement(sampleFormData)
      })

      expect(cacheDuringMutation).toBeDefined()
      expect(cacheDuringMutation!.data).toHaveLength(2)
      expect(cacheDuringMutation!.data[0]).toMatchObject({
        id: 'test-uuid-abc123',
        description: 'Café en la mañana',
        totalAmount: 25.5,
      })
      expect(cacheDuringMutation!.data[1].id).toBe('existing-movement-1')
    })
  })

  describe('createMovement — T9.6 fusión en cache paginada de IndexedDB', () => {
    it('fusiona el movimiento nuevo dentro de las páginas movements_page_* sin tocar claves individuales', async () => {
      setNavigatorOnLine(true)

      const existingPage = {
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

      keysMock.mockResolvedValue(['movements_page_1_20___', 'some-individual-movement-uuid'])
      getItemMock.mockImplementation((key: unknown) =>
        key === 'movements_page_1_20___' ? Promise.resolve(existingPage) : Promise.resolve(null),
      )

      const { wrapper } = createWrapper()
      const { result } = renderHook(() => useMutateMovement(), { wrapper })

      await act(async () => {
        await result.current.createMovement(sampleFormData)
      })

      const pageWriteCall = setItemMock.mock.calls.find(
        (call) => call[0] === 'movements_page_1_20___',
      ) as [string, typeof existingPage] | undefined

      expect(pageWriteCall).toBeDefined()
      const updatedPage = pageWriteCall![1]
      expect(updatedPage.data).toHaveLength(2)
      expect(updatedPage.data[0]).toMatchObject({ id: 'test-uuid-abc123' })
      expect(updatedPage.data[1].id).toBe('existing-movement-1')

      // La clave individual (registro por UUID, no de página) nunca se
      // sobreescribe por la fusión de páginas.
      const individualKeyWrite = setItemMock.mock.calls.find(
        (call) => call[0] === 'some-individual-movement-uuid',
      )
      expect(individualKeyWrite).toBeUndefined()
    })
  })

  describe('mergeMovementIntoPagedCache — fuga de filtro y duplicación (bug fix)', () => {
    it('NO inserta un movimiento "expense" en una página cacheada con filtro type=income', async () => {
      setNavigatorOnLine(true)

      const incomePage = {
        success: true,
        data: [
          {
            id: 'existing-income-1',
            type: 'income',
            description: 'Sueldo',
            totalAmount: 2000,
            date: '2026-06-29T00:00:00.000Z',
            isRecurring: false,
            updatedAt: '2026-06-29T00:00:00.000Z',
            items: [],
          },
        ],
        meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
      }

      // sampleFormData es un 'expense' — la key de abajo cachea solo 'income'.
      keysMock.mockResolvedValue(['movements_page_1_20_income__'])
      getItemMock.mockImplementation((key: unknown) =>
        key === 'movements_page_1_20_income__' ? Promise.resolve(incomePage) : Promise.resolve(null),
      )

      const { wrapper } = createWrapper()
      const { result } = renderHook(() => useMutateMovement(), { wrapper })

      await act(async () => {
        await result.current.createMovement(sampleFormData)
      })

      // No debe haber escritura alguna a la página 'income' — el expense
      // nunca debe filtrarse ahí.
      const pageWriteCall = setItemMock.mock.calls.find(
        (call) => call[0] === 'movements_page_1_20_income__',
      )
      expect(pageWriteCall).toBeUndefined()
    })

    it('remueve un movimiento de una página cacheada cuya edición ya no matchea el filtro de esa página', async () => {
      setNavigatorOnLine(true)

      const incomePage = {
        success: true,
        data: [
          {
            id: 'test-uuid-abc123',
            type: 'income',
            description: 'Vieja',
            totalAmount: 10,
            date: '2026-06-29T00:00:00.000Z',
            isRecurring: false,
            updatedAt: '2026-06-29T00:00:00.000Z',
            items: [],
          },
        ],
        meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
      }

      keysMock.mockResolvedValue(['movements_page_1_20_income__'])
      getItemMock.mockImplementation((key: unknown) =>
        key === 'movements_page_1_20_income__' ? Promise.resolve(incomePage) : Promise.resolve(null),
      )

      const { wrapper } = createWrapper()
      const { result } = renderHook(() => useMutateMovement(), { wrapper })

      // sampleFormData es 'expense' — editar un movimiento que estaba
      // cacheado como 'income' debe sacarlo de esa página, no duplicarlo.
      await act(async () => {
        await result.current.updateMovement({ id: 'test-uuid-abc123', data: sampleFormData })
      })

      const pageWriteCall = setItemMock.mock.calls.find(
        (call) => call[0] === 'movements_page_1_20_income__',
      ) as [string, typeof incomePage] | undefined

      expect(pageWriteCall).toBeDefined()
      expect(pageWriteCall![1].data).toHaveLength(0)
    })

    it('respeta `limit`: no deja que una página crezca más allá de su límite cacheado', async () => {
      setNavigatorOnLine(true)

      // Página con limit=1, ya llena con un movimiento más reciente que el nuevo.
      const fullPage = {
        success: true,
        data: [
          {
            id: 'existing-movement-1',
            type: 'expense',
            description: 'Más reciente',
            totalAmount: 100,
            date: '2026-06-30T00:00:00.000Z',
            isRecurring: false,
            updatedAt: '2026-06-30T00:00:00.000Z',
            items: [],
          },
        ],
        meta: { total: 1, page: 1, limit: 1, totalPages: 1 },
      }

      keysMock.mockResolvedValue(['movements_page_1_1___'])
      getItemMock.mockImplementation((key: unknown) =>
        key === 'movements_page_1_1___' ? Promise.resolve(fullPage) : Promise.resolve(null),
      )

      const { wrapper } = createWrapper()
      const { result } = renderHook(() => useMutateMovement(), { wrapper })

      // sampleFormData tiene date '2026-06-30' — igual al existente, pero el
      // punto es que la página nunca debe superar su `limit` de 1 item.
      await act(async () => {
        await result.current.createMovement(sampleFormData)
      })

      const pageWriteCall = setItemMock.mock.calls.find(
        (call) => call[0] === 'movements_page_1_1___',
      ) as [string, typeof fullPage] | undefined

      expect(pageWriteCall).toBeDefined()
      expect(pageWriteCall![1].data.length).toBeLessThanOrEqual(1)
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

  describe('updateMovement — rollback en error', () => {
    it('revierte el cache al estado anterior cuando api.post falla', async () => {
      setNavigatorOnLine(true)
      postMock.mockRejectedValue(new Error('Network error'))

      const { queryClient, wrapper } = createWrapper()

      const initialCacheData = {
        success: true,
        data: [
          {
            id: 'movement-1',
            type: 'expense',
            description: 'Descripción vieja',
            totalAmount: 10,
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
          await result.current.updateMovement({ id: 'movement-1', data: sampleFormData })
        } catch {
          // error esperado
        }
      })

      const currentCache = queryClient.getQueryData(['movements'])
      expect(currentCache).toEqual(initialCacheData)
    })
  })

  describe('createMovement/updateMovement — rollback de IndexedDB en error (bug fix)', () => {
    it('createMovement: elimina la entrada huérfana de movementsStore cuando api.post falla', async () => {
      setNavigatorOnLine(true)
      postMock.mockRejectedValue(new Error('Network error'))
      const { wrapper } = createWrapper()
      const { result } = renderHook(() => useMutateMovement(), { wrapper })

      await act(async () => {
        try {
          await result.current.createMovement(sampleFormData)
        } catch {
          // error esperado
        }
      })

      // La entrada nunca existió antes de esta mutación (createMovement),
      // así que el rollback debe borrarla en vez de dejarla huérfana.
      expect(removeItemMock).toHaveBeenCalledWith('test-uuid-abc123')
    })

    it('updateMovement: restaura la entrada anterior de movementsStore cuando api.post falla', async () => {
      setNavigatorOnLine(true)
      postMock.mockRejectedValue(new Error('Network error'))

      const previousMovement = {
        id: 'movement-1',
        type: 'expense',
        description: 'Descripción vieja',
        totalAmount: 10,
        date: '2026-06-29T00:00:00.000Z',
        isRecurring: false,
        updatedAt: '2026-06-29T00:00:00.000Z',
        items: [],
      }

      getItemMock.mockImplementation((key: unknown) =>
        key === 'movement-1' ? Promise.resolve(previousMovement) : Promise.resolve(null),
      )

      const { wrapper } = createWrapper()
      const { result } = renderHook(() => useMutateMovement(), { wrapper })

      await act(async () => {
        try {
          await result.current.updateMovement({ id: 'movement-1', data: sampleFormData })
        } catch {
          // error esperado
        }
      })

      // El último setItem para 'movement-1' debe ser la restauración del
      // snapshot previo (tomado en onMutate, antes de que mutationFn
      // sobreescribiera con los datos editados).
      const calls = setItemMock.mock.calls.filter((call) => call[0] === 'movement-1')
      expect(calls.length).toBeGreaterThanOrEqual(2)
      expect(calls[calls.length - 1][1]).toEqual(previousMovement)
    })

    it('restaura las páginas cacheadas de IndexedDB a su estado previo cuando api.post falla', async () => {
      setNavigatorOnLine(true)
      postMock.mockRejectedValue(new Error('Network error'))

      const originalPage = {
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

      keysMock.mockResolvedValue(['movements_page_1_20___'])
      getItemMock.mockImplementation((key: unknown) =>
        key === 'movements_page_1_20___' ? Promise.resolve(originalPage) : Promise.resolve(null),
      )

      const { wrapper } = createWrapper()
      const { result } = renderHook(() => useMutateMovement(), { wrapper })

      await act(async () => {
        try {
          await result.current.createMovement(sampleFormData)
        } catch {
          // error esperado
        }
      })

      const pageCalls = setItemMock.mock.calls.filter(
        (call) => call[0] === 'movements_page_1_20___',
      )
      // Última escritura a esa key debe ser la restauración del snapshot
      // original (1 item), no la fusión optimista de 2.
      expect(pageCalls[pageCalls.length - 1][1]).toEqual(originalPage)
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

  describe('updateMovement — T9.10 recurring_rule_id', () => {
    it('reenvía explícitamente el recurring_rule_id existente al editar (no lo pierde ni lo omite)', async () => {
      setNavigatorOnLine(true)
      const { wrapper } = createWrapper()
      const { result } = renderHook(() => useMutateMovement(), { wrapper })

      const editData: MovementFormData = {
        ...sampleFormData,
        isRecurring: true,
        recurringRuleId: 'rule-existing',
      }

      await act(async () => {
        await result.current.updateMovement({ id: 'movement-1', data: editData })
      })

      expect(postMock).toHaveBeenCalledWith(
        '/api/sync',
        expect.objectContaining({
          movements: expect.arrayContaining([
            expect.objectContaining({ recurring_rule_id: 'rule-existing' }),
          ]),
        }),
      )
    })

    it('bug fix: omite la key recurring_rule_id (no manda null) cuando el movimiento local nunca cargó ese campo', async () => {
      setNavigatorOnLine(true)
      const { wrapper } = createWrapper()
      const { result } = renderHook(() => useMutateMovement(), { wrapper })

      // sampleFormData no trae `recurringRuleId` -> queda `undefined`, como
      // ocurre con movimientos cacheados antes de que existiera este campo
      // (o generados por el cron sin la FK). Antes del fix, esto se mandaba
      // como `recurring_rule_id: null`, pisando una FK ya poblada server-side.
      await act(async () => {
        await result.current.updateMovement({ id: 'movement-legacy', data: sampleFormData })
      })

      const [, payload] = postMock.mock.calls[0] as [string, { movements: Array<Record<string, unknown>> }]
      const movementPayload = payload.movements[0]
      expect(movementPayload).not.toHaveProperty('recurring_rule_id')
    })

    it('sigue mandando recurring_rule_id: null cuando el usuario explícitamente quita la recurrencia', async () => {
      setNavigatorOnLine(true)
      const { wrapper } = createWrapper()
      const { result } = renderHook(() => useMutateMovement(), { wrapper })

      const editData: MovementFormData = {
        ...sampleFormData,
        recurringRuleId: null,
      }

      await act(async () => {
        await result.current.updateMovement({ id: 'movement-1', data: editData })
      })

      expect(postMock).toHaveBeenCalledWith(
        '/api/sync',
        expect.objectContaining({
          movements: expect.arrayContaining([
            expect.objectContaining({ recurring_rule_id: null }),
          ]),
        }),
      )
    })
  })

  describe('updateMovement — T9.6 reemplazo optimista en memoria', () => {
    it('reemplaza el movimiento editado en todas las páginas cacheadas antes de que la red resuelva', async () => {
      setNavigatorOnLine(true)
      const { queryClient, wrapper } = createWrapper()

      const initialCacheData = {
        success: true,
        data: [
          {
            id: 'movement-1',
            type: 'expense',
            description: 'Descripción vieja',
            totalAmount: 10,
            date: '2026-06-29T00:00:00.000Z',
            isRecurring: false,
            updatedAt: '2026-06-29T00:00:00.000Z',
            items: [],
          },
        ],
        meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
      }
      queryClient.setQueryData(['movements'], initialCacheData)

      let cacheDuringMutation: typeof initialCacheData | undefined
      postMock.mockImplementation(async () => {
        cacheDuringMutation = queryClient.getQueryData(['movements']) as typeof initialCacheData
        return { data: { success: true } }
      })

      const { result } = renderHook(() => useMutateMovement(), { wrapper })

      await act(async () => {
        await result.current.updateMovement({ id: 'movement-1', data: sampleFormData })
      })

      expect(cacheDuringMutation).toBeDefined()
      expect(cacheDuringMutation!.data).toHaveLength(1)
      expect(cacheDuringMutation!.data[0]).toMatchObject({
        id: 'movement-1',
        description: sampleFormData.description,
        totalAmount: sampleFormData.totalAmount,
      })
    })
  })

  describe('updateMovement — T9.6 fusión en cache paginada de IndexedDB', () => {
    it('reemplaza el movimiento editado dentro de la página que ya lo contenía', async () => {
      setNavigatorOnLine(true)

      const existingPage = {
        success: true,
        data: [
          {
            id: 'movement-1',
            type: 'expense',
            description: 'Descripción vieja',
            totalAmount: 10,
            date: '2026-06-29T00:00:00.000Z',
            isRecurring: false,
            updatedAt: '2026-06-29T00:00:00.000Z',
            items: [],
          },
        ],
        meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
      }

      keysMock.mockResolvedValue(['movements_page_1_20___'])
      getItemMock.mockImplementation((key: unknown) =>
        key === 'movements_page_1_20___' ? Promise.resolve(existingPage) : Promise.resolve(null),
      )

      const { wrapper } = createWrapper()
      const { result } = renderHook(() => useMutateMovement(), { wrapper })

      await act(async () => {
        await result.current.updateMovement({ id: 'movement-1', data: sampleFormData })
      })

      const pageWriteCall = setItemMock.mock.calls.find(
        (call) => call[0] === 'movements_page_1_20___',
      ) as [string, typeof existingPage] | undefined

      expect(pageWriteCall).toBeDefined()
      const updatedPage = pageWriteCall![1]
      // Reemplazo in-place: sigue habiendo un solo movimiento en la página,
      // ahora con los datos editados.
      expect(updatedPage.data).toHaveLength(1)
      expect(updatedPage.data[0]).toMatchObject({
        id: 'movement-1',
        description: sampleFormData.description,
        totalAmount: sampleFormData.totalAmount,
      })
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
