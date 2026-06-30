import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useUser } from '@/hooks/useUser'
import { api } from '@/lib/api'
import { QUERY_KEYS } from '@/constants/queryKeys'

interface Currency {
  code: string
  label: string
}

const CURRENCIES: Currency[] = [
  { code: 'USD', label: 'USD — Dólar estadounidense' },
  { code: 'EUR', label: 'EUR — Euro' },
  { code: 'MXN', label: 'MXN — Peso mexicano' },
  { code: 'COP', label: 'COP — Peso colombiano' },
  { code: 'ARS', label: 'ARS — Peso argentino' },
  { code: 'PEN', label: 'PEN — Sol peruano' },
  { code: 'CLP', label: 'CLP — Peso chileno' },
  { code: 'BRL', label: 'BRL — Real brasileño' },
  { code: 'GBP', label: 'GBP — Libra esterlina' },
  { code: 'JPY', label: 'JPY — Yen japonés' },
]

function getEmailInitial(email: string): string {
  return (email.charAt(0) ?? '?').toUpperCase()
}

export default function ProfilePage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: user, isLoading } = useUser()

  const [currency, setCurrency] = useState<string>('USD')
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saveSuccess, setSaveSuccess] = useState(false)

  useEffect(() => {
    if (user?.currency) {
      setCurrency(user.currency)
    }
  }, [user])

  const handleSave = async () => {
    setIsSaving(true)
    setSaveError(null)
    setSaveSuccess(false)

    try {
      await api.put('/api/user', { currency })
      await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.user })
      setSaveSuccess(true)
      setTimeout(() => setSaveSuccess(false), 2000)
    } catch {
      setSaveError('Error al guardar. Intenta de nuevo.')
    } finally {
      setIsSaving(false)
    }
  }

  if (isLoading) {
    return (
      <div className="flex flex-col gap-6 px-4 pt-4">
        <div className="flex items-center gap-3">
          <Skeleton className="w-16 h-16 rounded-full bg-slate-700" />
          <Skeleton className="h-5 w-40 bg-slate-700" />
        </div>
        <Skeleton className="h-12 w-full bg-slate-700" />
        <Skeleton className="h-12 w-full bg-slate-700" />
      </div>
    )
  }

  return (
    <div className="flex flex-col min-h-full">
      <div className="flex items-center gap-3 px-4 pt-4 pb-4 border-b border-slate-800">
        <button
          type="button"
          onClick={() => void navigate(-1)}
          className="p-2 -ml-2 rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          aria-label="Volver"
        >
          <ChevronLeft size={20} />
        </button>
        <h1 className="text-lg font-semibold text-white">Perfil y moneda</h1>
      </div>

      <div className="flex flex-col gap-6 px-4 py-6">
        {/* Avatar y email */}
        <div className="flex items-center gap-4">
          <div
            className="w-16 h-16 rounded-full bg-emerald-600 flex items-center justify-center flex-shrink-0"
            aria-hidden="true"
          >
            <span className="text-2xl font-bold text-white">
              {user?.email ? getEmailInitial(user.email) : '?'}
            </span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-slate-500 uppercase tracking-wide">Email</span>
            <span className="text-sm text-white break-all">{user?.email ?? '—'}</span>
          </div>
        </div>

        {/* Selector de moneda */}
        <div className="flex flex-col gap-2">
          <label
            htmlFor="currency-select"
            className="text-sm font-medium text-slate-300"
          >
            Moneda
          </label>
          <Select
            value={currency}
            onValueChange={(val) => setCurrency(val as string)}
          >
            <SelectTrigger
              id="currency-select"
              className="w-full h-12 bg-slate-800 border-slate-700 text-white"
              aria-label="Selecciona moneda"
            >
              <SelectValue placeholder="Selecciona una moneda" />
            </SelectTrigger>
            <SelectContent className="bg-slate-800 border-slate-700 text-white">
              {CURRENCIES.map(({ code, label }) => (
                <SelectItem key={code} value={code}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {saveError && (
          <p role="alert" className="text-sm text-red-400 text-center">
            {saveError}
          </p>
        )}
        {saveSuccess && (
          <p role="status" className="text-sm text-emerald-400 text-center">
            Cambios guardados correctamente
          </p>
        )}

        <Button
          onClick={() => void handleSave()}
          disabled={isSaving}
          className="w-full h-12 text-base font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50"
        >
          {isSaving ? 'Guardando...' : 'Guardar'}
        </Button>
      </div>
    </div>
  )
}
