import { useMutation, useQueryClient } from '@tanstack/react-query'
import { v4 as uuidv4 } from 'uuid'
import { api } from '@/lib/api'
import { tagsStore } from '@/lib/storage'
import { QUERY_KEYS } from '@/constants/queryKeys'
import { useSyncQueue } from '@/features/sync/useSyncQueue'
import { buildSyncPayload } from '@/features/sync/buildSyncPayload'
import type { Tag } from '@/types/tag.types'
import type { SyncAction } from '@/types/sync.types'
import type { TagFormData } from '@/schemas/tag.schema'

export function useMutateTags() {
  const queryClient = useQueryClient()
  const { enqueue } = useSyncQueue()

  // --- createTag ---
  const createMutation = useMutation({
    mutationFn: async (data: TagFormData) => {
      const id = uuidv4()
      const now = new Date().toISOString()

      const tag: Tag = {
        id,
        name: data.name,
        icon: data.icon,
        isCustom: true,
        categoryBudget: data.categoryBudget,
        updatedAt: now,
      }

      await tagsStore.setItem(id, tag)

      const syncAction: SyncAction = {
        id,
        action: 'upsert',
        type: 'tag',
        payload: {
          id,
          name: data.name,
          icon: data.icon,
          is_custom: true,
          category_budget: data.categoryBudget,
          updated_at: now,
        },
        timestamp: now,
      }

      if (navigator.onLine) {
        await api.post('/api/sync', buildSyncPayload([syncAction]))
      } else {
        await enqueue(syncAction)
      }

      return tag
    },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: QUERY_KEYS.tags })
      const previousData = queryClient.getQueryData(QUERY_KEYS.tags)
      return { previousData }
    },
    onError: (_err, _vars, context) => {
      if (context?.previousData !== undefined) {
        queryClient.setQueryData(QUERY_KEYS.tags, context.previousData)
      }
    },
    onSettled: async () => {
      // D6: esperar la invalidación antes de resolver la mutación (ver
      // mismo fix en useMutateMovement.ts) — misma condición de carrera
      // aplicable a presupuestos/tags.
      await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.tags })
    },
  })

  // --- deleteTag ---
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const now = new Date().toISOString()

      const syncAction: SyncAction = {
        id,
        action: 'delete',
        type: 'tag',
        payload: {
          id,
          updated_at: now,
        },
        timestamp: now,
      }

      await tagsStore.removeItem(id)

      if (navigator.onLine) {
        await api.post('/api/sync', buildSyncPayload([syncAction]))
      } else {
        await enqueue(syncAction)
      }
    },
    onMutate: async (id: string) => {
      await queryClient.cancelQueries({ queryKey: QUERY_KEYS.tags })
      const previousData = queryClient.getQueryData(QUERY_KEYS.tags)
      queryClient.setQueryData<Tag[]>(QUERY_KEYS.tags, (old) => {
        if (!old) return old
        return old.filter((t) => t.id !== id)
      })
      return { previousData }
    },
    onError: (_err, _vars, context) => {
      if (context?.previousData !== undefined) {
        queryClient.setQueryData(QUERY_KEYS.tags, context.previousData)
      }
    },
    onSettled: async () => {
      // D6: esperar la invalidación antes de resolver la mutación (ver
      // mismo fix en useMutateMovement.ts) — misma condición de carrera
      // aplicable a presupuestos/tags.
      await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.tags })
    },
  })

  // --- updateCategoryBudgets ---
  const updateBudgetsMutation = useMutation({
    mutationFn: async (updatedTags: Tag[]) => {
      const now = new Date().toISOString()

      const syncActions: SyncAction[] = updatedTags.map((tag) => ({
        id: tag.id,
        action: 'upsert',
        type: 'tag',
        payload: {
          id: tag.id,
          name: tag.name,
          icon: tag.icon,
          is_custom: tag.isCustom,
          category_budget: tag.categoryBudget ?? 0,
          updated_at: now,
        },
        timestamp: now,
      }))

      for (const tag of updatedTags) {
        await tagsStore.setItem(tag.id, { ...tag, updatedAt: now })
      }

      if (navigator.onLine) {
        await api.post('/api/sync', buildSyncPayload(syncActions))
      } else {
        for (const action of syncActions) {
          await enqueue(action)
        }
      }
    },
    onMutate: async (updatedTags: Tag[]) => {
      await queryClient.cancelQueries({ queryKey: QUERY_KEYS.tags })
      const previousData = queryClient.getQueryData(QUERY_KEYS.tags)
      queryClient.setQueryData<Tag[]>(QUERY_KEYS.tags, (old) => {
        if (!old) return old
        return old.map((t) => {
          const updated = updatedTags.find((u) => u.id === t.id)
          return updated ? { ...t, categoryBudget: updated.categoryBudget } : t
        })
      })
      return { previousData }
    },
    onError: (_err, _vars, context) => {
      if (context?.previousData !== undefined) {
        queryClient.setQueryData(QUERY_KEYS.tags, context.previousData)
      }
    },
    onSettled: async () => {
      // D6: esperar la invalidación antes de resolver la mutación (ver
      // mismo fix en useMutateMovement.ts) — misma condición de carrera
      // aplicable a presupuestos/tags.
      await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.tags })
    },
  })

  return {
    createTag: createMutation.mutateAsync,
    isCreating: createMutation.isPending,
    deleteTag: deleteMutation.mutateAsync,
    isDeleting: deleteMutation.isPending,
    updateCategoryBudgets: updateBudgetsMutation.mutateAsync,
    isUpdatingBudgets: updateBudgetsMutation.isPending,
  }
}
