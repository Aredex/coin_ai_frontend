import { useNavigate } from 'react-router-dom'
import { ChevronRight, LogOut } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useUser } from '@/hooks/useUser'

interface SettingsItem {
  label: string
  href: string
  description: string
}

const SETTINGS_ITEMS: SettingsItem[] = [
  {
    label: 'Presupuestos y categorías',
    href: '/settings/budget',
    description: 'Gestiona tu presupuesto mensual',
  },
  {
    label: 'Gastos recurrentes',
    href: '/settings/recurring',
    description: 'Administra pagos automáticos',
  },
  {
    label: 'Perfil y moneda',
    href: '/settings/profile',
    description: 'Configura tu cuenta',
  },
]

export default function SettingsPage() {
  const navigate = useNavigate()
  const { data: user } = useUser()

  const handleSignOut = async () => {
    await supabase.auth.signOut()
    void navigate('/login', { replace: true })
  }

  return (
    <div className="flex flex-col min-h-full">
      <div className="px-4 pt-6 pb-4">
        <h1 className="text-xl font-bold text-white">Ajustes</h1>
        {user?.email && (
          <p className="text-sm text-slate-400 mt-1">{user.email}</p>
        )}
      </div>

      <div className="flex flex-col gap-2 px-4">
        {SETTINGS_ITEMS.map(({ label, href, description }) => (
          <button
            key={href}
            type="button"
            onClick={() => void navigate(href)}
            className="flex items-center justify-between w-full px-4 py-4 bg-slate-800 rounded-xl text-left hover:bg-slate-700 active:bg-slate-600 transition-colors"
            aria-label={label}
          >
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-medium text-white">{label}</span>
              <span className="text-xs text-slate-400">{description}</span>
            </div>
            <ChevronRight size={16} className="text-slate-500 flex-shrink-0" />
          </button>
        ))}
      </div>

      <div className="mt-auto px-4 pb-8 pt-6">
        <button
          type="button"
          onClick={() => void handleSignOut()}
          className="flex items-center gap-3 w-full px-4 py-4 bg-slate-800 rounded-xl text-left hover:bg-slate-700 active:bg-slate-600 transition-colors"
          aria-label="Cerrar sesión"
        >
          <LogOut size={18} className="text-red-400" />
          <span className="text-sm font-medium text-red-400">Cerrar sesión</span>
        </button>
        <p className="text-center text-xs text-slate-600 mt-4">CoinAI v1.0.0</p>
      </div>
    </div>
  )
}
