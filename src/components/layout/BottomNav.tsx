import type { LucideIcon } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { LayoutDashboard, Plus, History, Settings } from 'lucide-react'
import { cn } from '@/lib/utils'

interface NavItem {
  label: string
  href: string
  icon: LucideIcon
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/', icon: LayoutDashboard },
  { label: 'Agregar', href: '/add', icon: Plus },
  { label: 'Historial', href: '/history', icon: History },
  { label: 'Ajustes', href: '/settings', icon: Settings },
]

export default function BottomNav() {
  const { pathname } = useLocation()

  return (
    <div className="fixed bottom-0 left-0 right-0 z-50">
      <nav
        className="max-w-md mx-auto bg-slate-800 border-t border-slate-700"
        aria-label="Navegación principal"
      >
        <ul className="flex">
          {NAV_ITEMS.map(({ label, href, icon: Icon }) => {
            const isActive = href === '/' ? pathname === '/' : pathname.startsWith(href)

            return (
              <li key={href} className="flex-1">
                <Link
                  to={href}
                  className={cn(
                    'flex flex-col items-center gap-1 py-3 text-xs transition-colors',
                    isActive
                      ? 'text-white'
                      : 'text-slate-400 hover:text-slate-200',
                  )}
                  aria-label={label}
                  aria-current={isActive ? 'page' : undefined}
                >
                  <Icon size={20} strokeWidth={isActive ? 2.5 : 1.5} />
                  <span>{label}</span>
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
    </div>
  )
}
