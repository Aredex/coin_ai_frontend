import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface MobileContainerProps {
  children: ReactNode
  className?: string
}

export default function MobileContainer({ children, className }: MobileContainerProps) {
  return (
    <div
      // `contain-layout` (CSS `contain: layout`) crea un containing block
      // para descendientes `position: fixed` (ej. AIChatFAB, BottomNav,
      // OfflineBanner), sin los efectos secundarios visuales de un
      // `transform` (blur de subpíxel, nuevo stacking/compositing layer).
      // Así el FAB queda anclado al ancho del contenedor mobile (max-w-md)
      // en vez del viewport completo en desktop (T9.11/RESP-01).
      className={cn(
        'max-w-md mx-auto min-h-screen bg-slate-900 text-white relative shadow-2xl contain-layout',
        className,
      )}
    >
      {children}
    </div>
  )
}
