import { useRef, useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useSyncQueue } from './useSyncQueue'
import { buildSyncPayload } from './buildSyncPayload'
import { api } from '@/lib/api'
import { QUERY_KEYS } from '@/constants/queryKeys'

export default function SyncEngine() {
  const isSyncing = useRef<boolean>(false)
  const { getQueue, clearItems } = useSyncQueue()
  const queryClient = useQueryClient()

  useEffect(() => {
    async function sync(): Promise<void> {
      if (isSyncing.current) return
      isSyncing.current = true
      try {
        const queue = await getQueue()
        if (queue.length === 0) return
        // Snapshot de IDs antes del POST para no borrar acciones encoladas
        // mientras el request está en vuelo (Fix 1)
        const sentIds = queue.map((a) => a.id)
        const body = buildSyncPayload(queue)
        await api.post('/api/sync', body)
        // clearItems e invalidateQueries solo se ejecutan si api.post resuelve OK.
        // Si lanza, el error propaga a safeSync y la cola se reintenta en el próximo evento online.
        await clearItems(sentIds)
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.movements })
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.tags })
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.user })
      } finally {
        isSyncing.current = false
      }
    }

    // Helper que captura errores para evitar unhandled rejections (Fix 4)
    // El catch vacío es intencional: la cola se preserva y se reintenta en el próximo evento 'online'
    const safeSync = () =>
      void sync().catch(() => {
        // Sync failed — queue is preserved; will retry on next 'online' event
      })

    if (navigator.onLine) safeSync()

    window.addEventListener('online', safeSync)
    return () => window.removeEventListener('online', safeSync)
  }, [getQueue, clearItems, queryClient])

  return null
}
