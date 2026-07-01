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
    mutationFn: async (data: MovementFormData) => {
      const id = uuidv4()
      const now = new Date().toISOString()
      const date = `${data.date}T00:00:00.000Z`
      const resolvedTags = getResolvedTags(data.tagIds)

      const { wireItems, wireItemTags, frontendItems } = buildItemsPayload(
        data,
        id,
        now,
        resolvedTags,
      )

      const movement: Movement = {
        id,
        type: data.type,
        description: data.description,
        totalAmount: data.totalAmount,
        date,
        isRecurring: data.isRecurring,
        updatedAt: now,
        items: frontendItems,
      }

      await movementsStore.setItem(id, movement)

      const syncAction: SyncAction = {
        id,
        action: 'upsert',
        type: 'movement',
        payload: {
          id,
          type: data.type,
          description: data.description,
          total_amount: data.totalAmount,
          date,
          is_recurring: data.isRecurring,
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
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: QUERY_KEYS.movements })
      // Snapshot all cached pages (prefix match covers ['movements', params] keys)
      const previousEntries = queryClient.getQueriesData<PaginatedResponse<Movement>>({
        queryKey: QUERY_KEYS.movements,
      })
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
      const date = `${data.date}T00:00:00.000Z`
      const resolvedTags = getResolvedTags(data.tagIds)

      const { wireItems, wireItemTags, frontendItems } = buildItemsPayload(
        data,
        id,
        now,
        resolvedTags,
      )

      const movement: Movement = {
        id,
        type: data.type,
        description: data.description,
        totalAmount: data.totalAmount,
        date,
        isRecurring: data.isRecurring,
        updatedAt: now,
        items: frontendItems,
      }

      await movementsStore.setItem(id, movement)

      const syncAction: SyncAction = {
        id,
        action: 'upsert',
        type: 'movement',
        payload: {
          id,
          type: data.type,
          description: data.description,
          total_amount: data.totalAmount,
          date,
          is_recurring: data.isRecurring,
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
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: QUERY_KEYS.movements })
      const previousEntries = queryClient.getQueriesData<PaginatedResponse<Movement>>({
        queryKey: QUERY_KEYS.movements,
      })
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

  return {
    createMovement: createMutation.mutateAsync,
    isCreating: createMutation.isPending,
    deleteMovement: deleteMutation.mutateAsync,
    isDeleting: deleteMutation.isPending,
    updateMovement: updateMutation.mutateAsync,
    isUpdating: updateMutation.isPending,
  }
}
