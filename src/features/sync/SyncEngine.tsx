import { useRef, useEffect } from 'react'
import { useSyncQueue } from './useSyncQueue'

export default function SyncEngine() {
  const isSyncing = useRef<boolean>(false)
  const { getQueue, clearItems } = useSyncQueue()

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
        // TODO (Fase 5): POST /api/sync con queue
        await clearItems(sentIds)
      } finally {
        isSyncing.current = false
      }
    }

    // Helper que captura errores para evitar unhandled rejections (Fix 4)
    const safeSync = () =>
      void sync().catch((err) => console.error('[SyncEngine] sync failed:', err))

    if (navigator.onLine) safeSync()

    window.addEventListener('online', safeSync)
    return () => window.removeEventListener('online', safeSync)
  }, [getQueue, clearItems])

  return null
}
