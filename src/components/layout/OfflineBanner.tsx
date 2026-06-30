import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { useOfflineStatus } from '@/hooks/useOfflineStatus'

type BannerState = 'hidden' | 'offline' | 'restored'

export default function OfflineBanner() {
  const { isOnline } = useOfflineStatus()
  const [bannerState, setBannerState] = useState<BannerState>('hidden')
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!isOnline) {
      if (timeoutRef.current !== null) {
        clearTimeout(timeoutRef.current)
        timeoutRef.current = null
      }
      setBannerState('offline')
    } else {
      if (bannerState === 'offline') {
        setBannerState('restored')
        timeoutRef.current = setTimeout(() => {
          setBannerState('hidden')
          timeoutRef.current = null
        }, 2000)
      }
    }

    return () => {
      if (timeoutRef.current !== null) {
        clearTimeout(timeoutRef.current)
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline])

  // El contenedor role="status" siempre permanece en el DOM para que los
  // lectores de pantalla tengan una live region estable y anuncien cambios
  // de contenido correctamente (Fix 5).
  // El atributo HTML `hidden` (no una clase CSS) lo excluye del árbol de
  // accesibilidad cuando no hay mensaje, lo que además preserva el
  // comportamiento de los tests existentes con queryByRole.
  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      hidden={bannerState === 'hidden'}
      className={cn(
        'fixed top-0 left-0 right-0 z-50 px-4 py-2 text-center text-sm font-medium',
        bannerState === 'offline' && 'bg-amber-400 text-amber-900',
        bannerState === 'restored' && 'bg-emerald-500 text-white',
      )}
    >
      {bannerState === 'offline' &&
        'Sin conexión — los cambios se sincronizarán cuando vuelvas a estar online'}
      {bannerState === 'restored' && '✓ Conexión restaurada'}
    </div>
  )
}
