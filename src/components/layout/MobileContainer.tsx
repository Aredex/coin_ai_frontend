import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface MobileContainerProps {
  children: ReactNode
  className?: string
}

export default function MobileContainer({ children, className }: MobileContainerProps) {
  return (
    <div
      className={cn(
        'max-w-md mx-auto min-h-screen bg-slate-900 text-white relative shadow-2xl',
        className,
      )}
    >
      {children}
    </div>
  )
}
