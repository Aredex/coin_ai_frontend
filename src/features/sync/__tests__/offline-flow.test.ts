import { jest } from '@jest/globals'
import { act, render, renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import React from 'react'
import { QUERY_KEYS } from '@/constants/queryKeys'
import type { SyncAction } from '@/types/sync.types'
import type { MovementFormData } from '@/schemas/movement.schema'

/**
 * T8.1 + T8.2 — Verificación offline-first end-to-end.
 *
 * Este suite ejercita la cadena REAL: useMutateMovement → useSyncQueue →
 * buildSyncPayload → SyncEngine. Solo se mockean los límites de I/O:
 *   - `@/lib/storage`: stores localForage respaldados por Maps EN MEMORIA, de
 *      modo que lo que escribe `enqueue` (real) es exactamente lo que lee
 *      `SyncEngine.getQueue` (real). Esto reproduce IndexedDB sin un navegador.
 *   - `@/lib/api`: Axios mockeado (named export `api`, no default).
 *
 * navigator.onLine se controla con Object.defineProperty; el drenaje de la cola
 * se dispara con el evento real `window.dispatchEvent(new Event('online'))`.
 */

// --- Backing stores en memoria (simulan IndexedDB) ---
const syncData = new Map<string, unknown>()
const movementsData = new Map<string, unknown>()

const syncStoreMock = {
  getItem: jest.fn((key: string) =>
    Promise.resolve(syncData.has(key) ? syncData.get(key) : null),
  ),
  setItem: jest.fn((key: string, value: unknown) => {
    syncData.set(key, value)
    return Promise.resolve(value)
  }),
  removeItem: jest.fn((key: string) => {
    syncData.delete(key)
    return Promise.resolve()
  }),
}

const movementsStoreMock = {
  getItem: jest.fn((key: string) =>
    Promise.resolve(movementsData.has(key) ? movementsData.get(key) : null),
  ),
  setItem: jest.fn((key: string, value: unknown) => {
    movementsData.set(key, value)
    return Promise.resolve(value)
  }),
  removeItem: jest.fn((key: string) => {
    movementsData.delete(key)
    return Promise.resolve()
  }),
  // T9.6: mergeMovementIntoPagedCache lee las claves del store para fusionar
  // el movimiento en las páginas cacheadas (`movements_page_*`). Este suite
  // nunca precarga páginas, así que siempre resuelve vacío — el merge se
  // convierte en un no-op, preservando el comportamiento ya cubierto acá.
  keys: jest.fn(() => Promise.resolve(Array.from(movementsData.keys()))),
}

const postMock = jest.fn()

jest.unstable_mockModule('@/lib/storage', () => ({
  syncStore: syncStoreMock,
  movementsStore: movementsStoreMock,
  tagsStore: { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() },
  userStore: { getItem: jest.fn(), setItem: jest.fn() },
  recurringStore: { getItem: jest.fn(), setItem: jest.fn() },
  SYNC_QUEUE_KEY: 'sync_queue',
}))

jest.unstable_mockModule('@/lib/api', () => ({
  api: { post: postMock, get: jest.fn() },
}))

// Importación dinámica DESPUÉS de configurar los mocks (patrón ESM del repo).
const { useMutateMovement } = await import('@/hooks/useMutateMovement')
const { default: SyncEngine } = await import('@/features/sync/SyncEngine')
const { buildSyncPayload } = await import('@/features/sync/buildSyncPayload')

const SYNC_QUEUE_KEY = 'sync_queue'
const UUID_V4_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

// --- Helpers ---
function setNavigatorOnLine(value: boolean): void {
  Object.defineProperty(navigator, 'onLine', {
    value,
    configurable: true,
    writable: true,
  })
}

function getQueueFromStore(): SyncAction[] {
  return (syncData.get(SYNC_QUEUE_KEY) as SyncAction[] | undefined) ?? []
}

// Deja que la cadena async (getQueue → post → clearItems → invalidate) se asiente
// a través de microtasks y un tick de macrotask (las escrituras al store añaden
// microtasks extra respecto al patrón mockeado de SyncEngine.test.tsx).
async function flushPromises(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
    for (let i = 0; i < 8; i += 1) {
      await Promise.resolve()
    }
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

// Monta SyncEngine en un QueryClientProvider fresco y expone un spy sobre
// invalidateQueries para observar las invalidaciones post-sync.
function renderEngine() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const invalidateSpy = jest.spyOn(queryClient, 'invalidateQueries')
  const utils = render(
    React.createElement(
      QueryClientProvider,
      { client: queryClient },
      React.createElement(SyncEngine),
    ),
  )
  return { ...utils, invalidateSpy }
}

const sampleFormData: MovementFormData = {
  type: 'expense',
  totalAmount: 12.75,
  description: 'Café offline',
  date: '2026-06-30',
  tagIds: ['tag-1'],
  isRecurring: false,
}

function buildAction(
  id: string,
  timestamp: string,
  payload: Record<string, unknown>,
): SyncAction {
  return {
    id,
    action: 'upsert',
    type: 'movement',
    payload: { id, ...payload },
    timestamp,
  }
}

beforeEach(() => {
  jest.clearAllMocks()
  syncData.clear()
  movementsData.clear()
  postMock.mockResolvedValue({
    data: { success: true, data: { synced_ids: {} } },
  })
})

afterEach(() => {
  setNavigatorOnLine(true)
})

describe('T8.1 — Escritura offline a IndexedDB', () => {
  it('T8.1: movement written to IndexedDB when offline', async () => {
    setNavigatorOnLine(false)
    const { wrapper } = createWrapper()
    const { result } = renderHook(() => useMutateMovement(), { wrapper })

    await act(async () => {
      await result.current.createMovement(sampleFormData)
    })

    // movementsStore.setItem fue llamado con (uuid, movement)
    expect(movementsStoreMock.setItem).toHaveBeenCalledTimes(1)
    const [idArg, movementArg] = movementsStoreMock.setItem.mock.calls[0] as [
      string,
      Record<string, unknown>,
    ]
    expect(idArg).toMatch(UUID_V4_REGEX)
    expect(movementArg).toMatchObject({
      id: idArg,
      type: 'expense',
      totalAmount: 12.75,
      isRecurring: false,
    })

    // El path offline NO toca la red.
    expect(postMock).not.toHaveBeenCalled()
  })

  it('T8.1: sync action enqueued when offline', async () => {
    setNavigatorOnLine(false)
    const { wrapper } = createWrapper()
    const { result } = renderHook(() => useMutateMovement(), { wrapper })

    await act(async () => {
      await result.current.createMovement(sampleFormData)
    })

    const movementId = (
      movementsStoreMock.setItem.mock.calls[0] as [string, unknown]
    )[0]

    const queue = getQueueFromStore()
    expect(queue).toHaveLength(1)
    expect(queue[0]).toMatchObject({
      id: movementId,
      action: 'upsert',
      type: 'movement',
    })
    expect((queue[0].payload as Record<string, unknown>).total_amount).toBe(12.75)
  })

  it('T8.1: no API call made when offline', async () => {
    setNavigatorOnLine(false)
    const { wrapper } = createWrapper()
    const { result } = renderHook(() => useMutateMovement(), { wrapper })

    await act(async () => {
      await result.current.createMovement(sampleFormData)
    })

    // Documenta explícitamente que el flujo offline-first nunca llama a /api/sync;
    // la única persistencia es local (IndexedDB) + cola de sync.
    expect(postMock).not.toHaveBeenCalled()
    expect(getQueueFromStore()).toHaveLength(1)
  })
})

describe('T8.2 — Restauración de conexión y drenaje de la cola', () => {
  it('T8.2: SyncEngine drains queue on online event', async () => {
    // Dos acciones distintas previamente encoladas (escritas directo al store).
    const a = buildAction('mov-a', '2026-06-30T10:00:00.000Z', { total_amount: 10 })
    const b = buildAction('mov-b', '2026-06-30T10:05:00.000Z', { total_amount: 20 })
    syncData.set(SYNC_QUEUE_KEY, [a, b])

    setNavigatorOnLine(false)
    renderEngine()
    await flushPromises()
    // Montado offline: aún no sincroniza.
    expect(postMock).not.toHaveBeenCalled()

    setNavigatorOnLine(true)
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    await flushPromises()

    // Un único POST con ambas acciones colapsadas por buildSyncPayload.
    expect(postMock).toHaveBeenCalledTimes(1)
    const [url, body] = postMock.mock.calls[0] as [
      string,
      { movements: unknown[] },
    ]
    expect(url).toBe('/api/sync')
    expect(body.movements).toHaveLength(2)
    expect(body).toEqual(buildSyncPayload([a, b]))
  })

  it('T8.2: queue cleared after successful sync', async () => {
    const a = buildAction('mov-a', '2026-06-30T10:00:00.000Z', { total_amount: 10 })
    syncData.set(SYNC_QUEUE_KEY, [a])

    setNavigatorOnLine(false)
    renderEngine()
    await flushPromises()

    setNavigatorOnLine(true)
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    await flushPromises()

    expect(postMock).toHaveBeenCalledTimes(1)
    // Tras el POST exitoso la cola queda vacía (clearItems borró los ids enviados).
    expect(getQueueFromStore()).toEqual([])
  })

  it('T8.2: invalidates movements + tags + user queries after sync', async () => {
    const a = buildAction('mov-a', '2026-06-30T10:00:00.000Z', { total_amount: 10 })
    syncData.set(SYNC_QUEUE_KEY, [a])

    setNavigatorOnLine(false)
    const { invalidateSpy } = renderEngine()
    await flushPromises()

    setNavigatorOnLine(true)
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    await flushPromises()

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: QUERY_KEYS.movements })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: QUERY_KEYS.tags })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: QUERY_KEYS.user })
  })

  it('T8.2: queue preserved if POST fails', async () => {
    postMock.mockRejectedValue(new Error('network down'))
    const a = buildAction('mov-a', '2026-06-30T10:00:00.000Z', { total_amount: 10 })
    const b = buildAction('mov-b', '2026-06-30T10:05:00.000Z', { total_amount: 20 })
    syncData.set(SYNC_QUEUE_KEY, [a, b])

    setNavigatorOnLine(false)
    const { invalidateSpy } = renderEngine()
    await flushPromises()

    setNavigatorOnLine(true)
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    await flushPromises()

    expect(postMock).toHaveBeenCalledTimes(1)
    // El POST falló: la cola NO se limpia (se reintenta en el próximo 'online').
    expect(getQueueFromStore()).toEqual([a, b])
    expect(invalidateSpy).not.toHaveBeenCalled()
  })
})

describe('T8.2 determinism — colapso LWW en buildSyncPayload', () => {
  it('T8.2 determinism: two upserts of same movement collapse to one LWW action', () => {
    const older = buildAction('mov-x', '2026-06-30T10:00:00.000Z', {
      total_amount: 10,
      updated_at: '2026-06-30T10:00:00.000Z',
    })
    const newer = buildAction('mov-x', '2026-06-30T11:00:00.000Z', {
      total_amount: 20,
      updated_at: '2026-06-30T11:00:00.000Z',
    })

    const payload = buildSyncPayload([older, newer])

    expect(payload.movements).toHaveLength(1)
    expect(payload.movements[0]).toMatchObject({
      id: 'mov-x',
      total_amount: 20,
      updated_at: '2026-06-30T11:00:00.000Z',
    })
  })

  it('T8.2 determinism: older updated_at does not overwrite newer', () => {
    const newer = buildAction('mov-y', '2026-06-30T11:00:00.000Z', {
      total_amount: 99,
      updated_at: '2026-06-30T11:00:00.000Z',
    })
    const older = buildAction('mov-y', '2026-06-30T10:00:00.000Z', {
      total_amount: 1,
      updated_at: '2026-06-30T10:00:00.000Z',
    })

    // Aunque la acción más nueva llegue primero, el colapso conserva su payload.
    const payload = buildSyncPayload([newer, older])

    expect(payload.movements).toHaveLength(1)
    expect(payload.movements[0]).toMatchObject({
      id: 'mov-y',
      total_amount: 99,
      updated_at: '2026-06-30T11:00:00.000Z',
    })
  })
})
