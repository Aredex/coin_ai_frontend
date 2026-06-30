import { useCallback } from 'react'
import { syncStore, SYNC_QUEUE_KEY } from '@/lib/storage'
import type { SyncAction } from '@/types/sync.types'

// Serializes concurrent writes to prevent lost-update race conditions (Fix 2)
let writeLock: Promise<void> = Promise.resolve()

export function useSyncQueue() {
  const getQueue = useCallback(async (): Promise<SyncAction[]> => {
    const queue = await syncStore.getItem<SyncAction[]>(SYNC_QUEUE_KEY)
    return queue ?? []
  }, [])

  // Lee directamente del store para mantener deps vacías y evitar ciclos.
  // Las escrituras se serializan con writeLock para evitar lost-updates concurrentes.
  const enqueue = useCallback(async (action: SyncAction): Promise<void> => {
    const current = writeLock
    writeLock = current.then(async () => {
      const existing = (await syncStore.getItem<SyncAction[]>(SYNC_QUEUE_KEY)) ?? []
      const filtered = existing.filter((item) => item.id !== action.id)
      await syncStore.setItem(SYNC_QUEUE_KEY, [...filtered, action])
    })
    await writeLock
  }, [])

  const clearQueue = useCallback(async (): Promise<void> => {
    await syncStore.setItem(SYNC_QUEUE_KEY, [])
  }, [])

  // Borra solo los IDs especificados para no destruir acciones encoladas
  // mientras un sync estaba en vuelo (Fix 1)
  const clearItems = useCallback(async (ids: string[]): Promise<void> => {
    const current = (await syncStore.getItem<SyncAction[]>(SYNC_QUEUE_KEY)) ?? []
    const remaining = current.filter((a) => !ids.includes(a.id))
    await syncStore.setItem(SYNC_QUEUE_KEY, remaining)
  }, [])

  return { getQueue, enqueue, clearQueue, clearItems }
}
