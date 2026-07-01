import { useMutation, useQueryClient } from '@tanstack/react-query'
import { v4 as uuidv4 } from 'uuid'
import { api } from '@/lib/api'
import { movementsStore } from '@/lib/storage'
import { QUERY_KEYS } from '@/constants/queryKeys'
import { useSyncQueue } from '@/features/sync/useSyncQueue'
import { buildSyncPayload } from '@/features/sync/buildSyncPayload'
import type { Movement, Item, ItemTag } from '@/types/movement.types'
import type { Tag } from '@/types/tag.types'
import type { SyncAction } from '@/types/sync.types'
import type { MovementFormData } from '@/schemas/movement.schema'
import type { PaginatedResponse } from '@/types/api.types'

// Wire-format types match the Prisma schema (snake_case)
type WireItem = {
  id: string
  movement_id: string
  name: string
  price: number
  quantity: number
  updated_at: string
}

type WireItemTag = {
  item_id: string
  tag_id: string
}

type ItemsPayload = {
  wireItems: WireItem[]
  wireItemTags: WireItemTag[]
  frontendItems: Item[]
}

/**
 * Wire-format payload for a RecurringRule sync action — matches the backend's
 * `RecurringRuleSyncDto` (snake_case). Built by `ManualEntryPage` when a new
 * recurring movement is created and passed to `createMovement` so both the
 * rule and its owning movement travel in the same `/api/sync` batch (bug
 * fix: previously the rule was only ever persisted to local `recurringStore`,
 * never synced to the backend).
 */
export type RecurringRuleWirePayload = {
  id: string
  movement_template: {
    type: 'income' | 'expense'
    description: string
    total_amount: number
    items: Array<{ name: string; price: number; quantity: number; tags: string[] }>
  }
  frequency: 'daily' | 'weekly' | 'monthly'
  execution_type: 'auto' | 'manual'
  next_execution_date: string
  updated_at: string
}

function buildRecurringRuleSyncAction(rule: RecurringRuleWirePayload): SyncAction {
  return {
    id: rule.id,
    action: 'upsert',
    type: 'recurring_rule',
    payload: rule,
    timestamp: rule.updated_at,
  }
}

/**
 * Builds the items and item_tags payloads for a movement sync action.
 *
 * Strategy:
 * - If the form provided explicit items, use them.
 * - If no items were provided, create one synthetic item representing the whole
 *   movement so that tags (which require item_id in the DB) can be attached.
 * - All tagIds are attached to every item (tags are selected at movement level).
 *
 * Contract (HIST-11 / D5): the synthetic item is only created when
 * `data.items` is genuinely empty. Callers editing a movement that used to
 * be a "gasto rápido" (single item mirroring description/totalAmount) must
 * NOT pass that placeholder back as an explicit item — otherwise editing
 * description/totalAmount without touching the items section would desync
 * the stale item from the movement's own fields. See
 * `isSyntheticPlaceholderItem` in ManualEntryPage.tsx, which filters it out
 * before it ever reaches this function.
 */
function buildItemsPayload(
  data: MovementFormData,
  movementId: string,
  timestamp: string,
  resolvedTags: ItemTag[],
): ItemsPayload {
  const rawItems = data.items ?? []
  const hasExplicitItems = rawItems.length > 0

  let wireItems: WireItem[]

  if (hasExplicitItems) {
    wireItems = rawItems.map((item) => ({
      id: uuidv4(),
      movement_id: movementId,
      name: item.name,
      price: item.price,
      quantity: item.quantity,
      updated_at: timestamp,
    }))
  } else {
    wireItems = [
      {
        id: uuidv4(),
        movement_id: movementId,
        name: data.description,
        price: data.totalAmount,
        quantity: 1,
        updated_at: timestamp,
      },
    ]
  }

  // Each item gets all movement-level tags (deduped at display time)
  const wireItemTags: WireItemTag[] = wireItems.flatMap((wireItem) =>
    data.tagIds.map((tagId) => ({ item_id: wireItem.id, tag_id: tagId })),
  )

  const frontendItems: Item[] = wireItems.map((wireItem) => ({
    id: wireItem.id,
    name: wireItem.name,
    price: wireItem.price,
    quantity: wireItem.quantity,
    tags: resolvedTags,
  }))

  return { wireItems, wireItemTags, frontendItems }
}

type PageKeyFilter = {
  limit: number
  type: string
  startDate: string
  endDate: string
}

const PAGE_KEY_PREFIX = 'movements_page_'

/**
 * Parses the filter encoded in a `movements_page_${page}_${limit}_${type}_${startDate}_${endDate}`
 * key (see `useMovements.ts`). None of the individual fields can contain an
 * underscore (page/limit are numbers, type is `income`/`expense`/empty,
 * dates are `YYYY-MM-DD`/empty), so a plain split is safe. Returns `null`
 * for malformed keys so callers can skip them defensively.
 */
function parsePageKey(key: string): PageKeyFilter | null {
  const rest = key.slice(PAGE_KEY_PREFIX.length)
  const parts = rest.split('_')
  if (parts.length !== 5) return null

  const [, limitStr, type, startDate, endDate] = parts
  const limit = Number(limitStr)
  if (!Number.isFinite(limit) || limit <= 0) return null

  return { limit, type, startDate, endDate }
}

/** Whether `movement` belongs in a page cached under the given filter. */
function movementMatchesPageFilter(movement: Movement, filter: PageKeyFilter): boolean {
  if (filter.type && movement.type !== filter.type) return false

  const movementDate = movement.date.slice(0, 10)
  if (filter.startDate && movementDate < filter.startDate) return false
  if (filter.endDate && movementDate > filter.endDate) return false

  return true
}

function sortMovementsByDateDesc(movements: Movement[]): Movement[] {
  return [...movements].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
  )
}

/**
 * T9.6: fusiona el movimiento nuevo/editado dentro de las entradas de cache
 * paginada (`movements_page_*`) persistidas en `movementsStore` (IndexedDB),
 * para que el movimiento sobreviva a un reload mientras el dispositivo sigue
 * offline (el cache en memoria de TanStack Query se pierde en cada refresh).
 *
 * Solo itera claves que empiezan con `movements_page_` — `movementsStore`
 * también guarda registros individuales bajo su propio UUID como clave en la
 * misma tabla, y esas nunca deben tratarse como una página.
 *
 * Bug fix: antes esto insertaba el movimiento en TODAS las páginas sin
 * chequear el filtro codificado en la key, causando fugas entre filtros
 * (ej. un `expense` apareciendo en una página `type=income`) y duplicados
 * que excedían `limit`. Ahora cada página solo se muta si el movimiento
 * matchea su filtro (`type`/rango de fecha), el orden se recalcula por
 * fecha en vez de un prepend ciego, y el resultado se recorta a `limit`.
 */
async function mergeMovementIntoPagedCache(movement: Movement): Promise<void> {
  const keys = await movementsStore.keys()
  const pageKeys = keys.filter((key) => key.startsWith(PAGE_KEY_PREFIX))

  await Promise.all(
    pageKeys.map(async (key) => {
      const filter = parsePageKey(key)
      if (!filter) return

      const page = await movementsStore.getItem<PaginatedResponse<Movement>>(key)
      if (!page) return

      const exists = page.data.some((m) => m.id === movement.id)
      const matchesFilter = movementMatchesPageFilter(movement, filter)

      if (exists && !matchesFilter) {
        // The movement used to belong to this page (e.g. its type/date
        // changed on edit) and no longer matches — drop it instead of
        // leaving a stale/incorrect entry behind.
        const nextData = page.data.filter((m) => m.id !== movement.id)
        await movementsStore.setItem(key, { ...page, data: nextData })
        return
      }

      if (!exists && !matchesFilter) {
        // Never belonged here — do not leak it into a page with a
        // different type/date-range filter.
        return
      }

      const merged = exists
        ? page.data.map((m) => (m.id === movement.id ? movement : m))
        : [movement, ...page.data]

      // Recompute order by date and respect the page's `limit` — sorting
      // first means slicing naturally drops whichever item (old or new)
      // falls outside the page instead of letting it grow unbounded.
      const nextData = sortMovementsByDateDesc(merged).slice(0, filter.limit)

      await movementsStore.setItem(key, { ...page, data: nextData })
    }),
  )
}

type IndexedDbSnapshot = {
  previousPages: Array<[string, PaginatedResponse<Movement> | null]>
  previousIndividual: Movement | null
}

/**
 * Snapshots the current IndexedDB state (individual movement entry + every
 * cached `movements_page_*` page) BEFORE `mutationFn` writes to it, so
 * `onError` can compensate if `api.post` fails after those writes already
 * landed. Must run inside `onMutate` (before `mutationFn`), not after —
 * otherwise the "previous" state would already include the new write.
 */
async function snapshotIndexedDbState(id: string): Promise<IndexedDbSnapshot> {
  const keys = await movementsStore.keys()
  const pageKeys = keys.filter((key) => key.startsWith(PAGE_KEY_PREFIX))

  const previousPages = await Promise.all(
    pageKeys.map(
      async (key): Promise<[string, PaginatedResponse<Movement> | null]> => [
        key,
        await movementsStore.getItem<PaginatedResponse<Movement>>(key),
      ],
    ),
  )
  const previousIndividual = await movementsStore.getItem<Movement>(id)

  return { previousPages, previousIndividual }
}

/**
 * Bug fix: writes to `movementsStore` (individual entry + paged cache merge)
 * used to run before `api.post`, with no compensation on failure — only the
 * in-memory TanStack Query cache was rolled back in `onError`, leaving
 * orphaned IndexedDB writes behind after a failed sync. Restores both the
 * individual entry and every cached page to their pre-mutation snapshot.
 */
async function restoreIndexedDbState(id: string, snapshot: IndexedDbSnapshot): Promise<void> {
  await Promise.all(
    snapshot.previousPages.map(([key, page]) =>
      page ? movementsStore.setItem(key, page) : movementsStore.removeItem(key),
    ),
  )

  if (snapshot.previousIndividual) {
    await movementsStore.setItem(id, snapshot.previousIndividual)
  } else {
    await movementsStore.removeItem(id)
  }
}

/**
 * Construye el `Movement` (shape de frontend) y los payloads wire-format
 * (snake_case) a partir de los datos del formulario. Compartido entre
 * `mutationFn` (persistencia real) y `onMutate` (actualización optimista del
 * cache en memoria) de `createMutation`/`updateMutation` para que ambos
 * construyan el mismo shape de movimiento.
 */
function buildMovement(
  id: string,
  data: MovementFormData,
  now: string,
  resolvedTags: ItemTag[],
): { movement: Movement; wireItems: WireItem[]; wireItemTags: WireItemTag[] } {
  const date = `${data.date}T00:00:00.000Z`
  const { wireItems, wireItemTags, frontendItems } = buildItemsPayload(data, id, now, resolvedTags)

  const movement: Movement = {
    id,
    type: data.type,
    description: data.description,
    totalAmount: data.totalAmount,
    date,
    isRecurring: data.isRecurring,
    recurringRuleId: data.recurringRuleId ?? null,
    updatedAt: now,
    items: frontendItems,
  }

  return { movement, wireItems, wireItemTags }
}

export function useMutateMovement() {
  const queryClient = useQueryClient()
  const { enqueue } = useSyncQueue()

  /**
   * Resolves tag IDs to ItemTag objects using the TanStack Query tags cache.
   * Falls back to empty objects if tags aren't cached yet.
   */
  function getResolvedTags(tagIds: string[]): ItemTag[] {
    const allTags = queryClient.getQueryData<Tag[]>(QUERY_KEYS.tags) ?? []
    return tagIds
      .map((id) => allTags.find((t) => t.id === id))
      .filter((t): t is Tag => t !== undefined)
      .map(({ id, name, icon }) => ({ id, name, icon }))
  }

  // --- createMovement ---
  const createMutation = useMutation({
    mutationFn: async ({
      id,
      data,
      recurringRule,
    }: {
      id: string
      data: MovementFormData
      recurringRule?: RecurringRuleWirePayload
    }) => {
      const now = new Date().toISOString()
      const resolvedTags = getResolvedTags(data.tagIds)
      const { movement, wireItems, wireItemTags } = buildMovement(id, data, now, resolvedTags)

      await movementsStore.setItem(id, movement)
      // T9.6: fusionar también en la(s) página(s) cacheadas para que
      // sobreviva a un reload offline (no solo al cache en memoria).
      await mergeMovementIntoPagedCache(movement)

      const movementSyncAction: SyncAction = {
        id,
        action: 'upsert',
        type: 'movement',
        payload: {
          id,
          type: data.type,
          description: data.description,
          total_amount: data.totalAmount,
          date: movement.date,
          is_recurring: data.isRecurring,
          // T9.10: FK opcional a la RecurringRule (null si no es recurrente).
          recurring_rule_id: data.recurringRuleId ?? null,
          updated_at: now,
        },
        timestamp: now,
        items: wireItems,
        item_tags: wireItemTags,
      }

      // Bug fix: al crear un movimiento recurrente nuevo, la RecurringRule
      // solo se guardaba en `recurringStore` (IndexedDB local) y nunca se
      // encolaba hacia el backend. Ahora viaja en el mismo batch que el
      // movimiento — la regla se encola/envía ANTES que el movimiento (el
      // backend además ordena su propio procesamiento internamente).
      if (recurringRule) {
        const recurringSyncAction = buildRecurringRuleSyncAction(recurringRule)

        if (navigator.onLine) {
          await api.post(
            '/api/sync',
            buildSyncPayload([recurringSyncAction, movementSyncAction]),
          )
        } else {
          await enqueue(recurringSyncAction)
          await enqueue(movementSyncAction)
        }
      } else if (navigator.onLine) {
        await api.post('/api/sync', buildSyncPayload([movementSyncAction]))
      } else {
        await enqueue(movementSyncAction)
      }

      return movement
    },
    onMutate: async ({
      id,
      data,
    }: {
      id: string
      data: MovementFormData
      recurringRule?: RecurringRuleWirePayload
    }) => {
      await queryClient.cancelQueries({ queryKey: QUERY_KEYS.movements })
      // Snapshot all cached pages (prefix match covers ['movements', params] keys)
      const previousEntries = queryClient.getQueriesData<PaginatedResponse<Movement>>({
        queryKey: QUERY_KEYS.movements,
      })
      // Bug fix: snapshot IndexedDB state before mutationFn writes to it, so
      // onError can restore it if api.post fails (see restoreIndexedDbState).
      const indexedDbSnapshot = await snapshotIndexedDbState(id)

      // T9.6: inserción optimista en todas las páginas cacheadas en memoria,
      // análoga al patrón ya usado por deleteMutation.
      const resolvedTags = getResolvedTags(data.tagIds)
      const { movement } = buildMovement(id, data, new Date().toISOString(), resolvedTags)
      queryClient.setQueriesData<PaginatedResponse<Movement>>(
        { queryKey: QUERY_KEYS.movements },
        (old) => {
          if (!old) return old
          return { ...old, data: [movement, ...old.data] }
        },
      )

      return { previousEntries, indexedDbSnapshot }
    },
    onError: async (_err, { id }, context) => {
      context?.previousEntries.forEach(([key, data]) =>
        queryClient.setQueryData(key, data),
      )
      if (context) {
        await restoreIndexedDbState(id, context.indexedDbSnapshot)
      }
    },
    onSettled: async () => {
      // D6: esperar la invalidación (no fire-and-forget) para que el cache
      // quede fresco antes de que mutateAsync() resuelva y el componente
      // navegue — evita la condición de carrera que dejaba a Dashboard/
      // Historial mostrando datos viejos hasta un reload manual.
      await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.movements })
    },
  })

  // --- deleteMovement ---
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const now = new Date().toISOString()

      // Find the existing movement across all cached pages
      const allPages = queryClient.getQueriesData<PaginatedResponse<Movement>>({
        queryKey: QUERY_KEYS.movements,
      })
      let existing: Movement | undefined
      for (const [, page] of allPages) {
        existing = page?.data.find((m) => m.id === id)
        if (existing) break
      }

      const syncAction: SyncAction = {
        id,
        action: 'delete',
        type: 'movement',
        payload: {
          id,
          type: existing?.type ?? 'expense',
          description: existing?.description ?? null,
          total_amount: existing?.totalAmount ?? 0,
          date: existing?.date ?? now,
          is_recurring: existing?.isRecurring ?? false,
          updated_at: now,
        },
        timestamp: now,
      }

      await movementsStore.removeItem(id)

      if (navigator.onLine) {
        await api.post('/api/sync', buildSyncPayload([syncAction]))
      } else {
        await enqueue(syncAction)
      }
    },
    onMutate: async (id: string) => {
      await queryClient.cancelQueries({ queryKey: QUERY_KEYS.movements })
      const previousEntries = queryClient.getQueriesData<PaginatedResponse<Movement>>({
        queryKey: QUERY_KEYS.movements,
      })
      // Optimistically remove from all cached pages
      queryClient.setQueriesData<PaginatedResponse<Movement>>(
        { queryKey: QUERY_KEYS.movements },
        (old) => {
          if (!old) return old
          return { ...old, data: old.data.filter((m) => m.id !== id) }
        },
      )
      return { previousEntries }
    },
    onError: (_err, _vars, context) => {
      context?.previousEntries.forEach(([key, data]) =>
        queryClient.setQueryData(key, data),
      )
    },
    onSettled: async () => {
      // D6: esperar la invalidación (no fire-and-forget) para que el cache
      // quede fresco antes de que mutateAsync() resuelva y el componente
      // navegue — evita la condición de carrera que dejaba a Dashboard/
      // Historial mostrando datos viejos hasta un reload manual.
      await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.movements })
    },
  })

  // --- updateMovement ---
  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: MovementFormData }) => {
      const now = new Date().toISOString()
      const resolvedTags = getResolvedTags(data.tagIds)
      const { movement, wireItems, wireItemTags } = buildMovement(id, data, now, resolvedTags)

      await movementsStore.setItem(id, movement)
      // T9.6: fusionar también en la(s) página(s) cacheadas para que la
      // edición sobreviva a un reload offline.
      await mergeMovementIntoPagedCache(movement)

      const syncAction: SyncAction = {
        id,
        action: 'upsert',
        type: 'movement',
        payload: {
          id,
          type: data.type,
          description: data.description,
          total_amount: data.totalAmount,
          date: movement.date,
          is_recurring: data.isRecurring,
          // T9.10: se reenvía explícitamente (aunque no sea editable en el
          // form) para que el backend no borre una FK ya asociada — ver
          // ManualEntryPage.onSubmit, que la precarga desde existingMovement.
          // Bug fix: antes se mandaba `data.recurringRuleId ?? null`, lo que
          // coaccionaba `undefined` (movimiento local nunca cargó este campo,
          // ej. creado antes de este feature o generado/cacheado por el cron
          // sin recurringRuleId) a `null` explícito — y el backend SÍ
          // distingue `undefined` (omitido → preserva la FK existente) de
          // `null` (borra la FK). Solo se manda la key cuando el usuario
          // realmente tiene un valor cargado (incluyendo `null` explícito,
          // que sí representa "quitar la recurrencia").
          ...(data.recurringRuleId !== undefined && {
            recurring_rule_id: data.recurringRuleId,
          }),
          updated_at: now,
        },
        timestamp: now,
        items: wireItems,
        item_tags: wireItemTags,
      }

      if (navigator.onLine) {
        await api.post('/api/sync', buildSyncPayload([syncAction]))
      } else {
        await enqueue(syncAction)
      }

      return movement
    },
    onMutate: async ({ id, data }: { id: string; data: MovementFormData }) => {
      await queryClient.cancelQueries({ queryKey: QUERY_KEYS.movements })
      const previousEntries = queryClient.getQueriesData<PaginatedResponse<Movement>>({
        queryKey: QUERY_KEYS.movements,
      })
      // Bug fix: snapshot IndexedDB state before mutationFn writes to it, so
      // onError can restore it if api.post fails (see restoreIndexedDbState).
      const indexedDbSnapshot = await snapshotIndexedDbState(id)

      // T9.6: reemplazo optimista en todas las páginas cacheadas en memoria
      // donde ya exista el movimiento editado.
      const resolvedTags = getResolvedTags(data.tagIds)
      const { movement } = buildMovement(id, data, new Date().toISOString(), resolvedTags)
      queryClient.setQueriesData<PaginatedResponse<Movement>>(
        { queryKey: QUERY_KEYS.movements },
        (old) => {
          if (!old) return old
          return { ...old, data: old.data.map((m) => (m.id === id ? movement : m)) }
        },
      )

      return { previousEntries, indexedDbSnapshot }
    },
    onError: async (_err, { id }, context) => {
      context?.previousEntries.forEach(([key, data]) =>
        queryClient.setQueryData(key, data),
      )
      if (context) {
        await restoreIndexedDbState(id, context.indexedDbSnapshot)
      }
    },
    onSettled: async () => {
      // D6: esperar la invalidación (no fire-and-forget) para que el cache
      // quede fresco antes de que mutateAsync() resuelva y el componente
      // navegue — evita la condición de carrera que dejaba a Dashboard/
      // Historial mostrando datos viejos hasta un reload manual.
      await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.movements })
    },
  })

  // createMovement genera el `id` una sola vez (fuera del ciclo de
  // TanStack Query) para que `onMutate` (cache optimista) y `mutationFn`
  // (persistencia real) construyan el mismo movimiento con idéntico id —
  // ver `buildMovement`.
  async function createMovement(
    data: MovementFormData,
    recurringRule?: RecurringRuleWirePayload,
  ): Promise<Movement> {
    const id = uuidv4()
    return createMutation.mutateAsync({ id, data, recurringRule })
  }

  return {
    createMovement,
    isCreating: createMutation.isPending,
    deleteMovement: deleteMutation.mutateAsync,
    isDeleting: deleteMutation.isPending,
    updateMovement: updateMutation.mutateAsync,
    isUpdating: updateMutation.isPending,
  }
}
