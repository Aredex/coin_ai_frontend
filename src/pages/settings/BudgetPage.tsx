import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useUser } from '@/hooks/useUser'
import { useTags } from '@/hooks/useTags'
import { useMutateTags } from '@/hooks/useMutateTags'
import { api } from '@/lib/api'
import { QUERY_KEYS } from '@/constants/queryKeys'
import { getTagLabel } from '@/constants/tags'
import * as LucideIcons from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { Tag } from '@/types/tag.types'

function DynamicIcon({ name }: { name: string }) {
  const Icon = (LucideIcons as unknown as Record<string, LucideIcon>)[name] ?? LucideIcons.Tag
  return <Icon size={16} className="text-slate-400 flex-shrink-0" />
}

function BudgetSkeleton() {
  return (
    <div className="flex flex-col gap-4 px-4 pt-4">
      <Skeleton className="h-8 w-40 bg-slate-700" />
      <Skeleton className="h-12 w-full bg-slate-700" />
      <Skeleton className="h-5 w-32 bg-slate-700" />
      <div className="flex flex-col gap-2 mt-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-12 w-full bg-slate-700" />
        ))}
      </div>
    </div>
  )
}

export default function BudgetPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: user, isLoading: isLoadingUser } = useUser()
  const { data: tags = [], isLoading: isLoadingTags } = useTags()
  const { updateCategoryBudgets, isUpdatingBudgets } = useMutateTags()

  const [globalBudget, setGlobalBudget] = useState<string>('')
  const [categoryBudgets, setCategoryBudgets] = useState<Record<string, string>>({})
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  useEffect(() => {
    if (user) {
      setGlobalBudget(String(user.globalBudget ?? 0))
    }
  }, [user])

  useEffect(() => {
    if (tags.length > 0) {
      const initial: Record<string, string> = {}
      for (const tag of tags) {
        initial[tag.id] = String(tag.categoryBudget ?? 0)
      }
      setCategoryBudgets(initial)
    }
  }, [tags])

  const parsedGlobal = parseFloat(globalBudget) || 0
  const totalAssigned = Object.values(categoryBudgets).reduce(
    (sum, val) => sum + (parseFloat(val) || 0),
    0,
  )
  const unassigned = parsedGlobal - totalAssigned
  const hasValidationError =
    totalAssigned > parsedGlobal || (parsedGlobal === 0 && totalAssigned > 0)

  const handleSave = async () => {
    if (hasValidationError) return
    setIsSaving(true)
    setSaveError(null)

    try {
      await api.put('/api/user', { globalBudget: parsedGlobal })
      void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.user })

      const updatedTags: Tag[] = tags.map((tag) => ({
        ...tag,
        categoryBudget: parseFloat(categoryBudgets[tag.id] ?? '0') || 0,
      }))
      await updateCategoryBudgets(updatedTags)

      void navigate(-1)
    } catch {
      setSaveError('Error al guardar. Intenta de nuevo.')
    } finally {
      setIsSaving(false)
    }
  }

  if (isLoadingUser || isLoadingTags) {
    return <BudgetSkeleton />
  }

  const isPending = isSaving || isUpdatingBudgets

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
        <h1 className="text-lg font-semibold text-white">Presupuestos</h1>
      </div>

      <div className="flex flex-col gap-6 px-4 py-4 pb-32">
        {/* Presupuesto global */}
        <div>
          <label
            htmlFor="global-budget"
            className="text-sm font-medium text-slate-300 mb-2 block"
          >
            Presupuesto mensual total
          </label>
          <Input
            id="global-budget"
            type="number"
            min="0"
            step="0.01"
            value={globalBudget}
            onChange={(e) => setGlobalBudget(e.target.value)}
            className="bg-slate-800 border-slate-700 text-white text-lg font-semibold h-12"
            aria-label="Presupuesto global mensual"
          />
          <p
            className={`text-sm mt-1.5 ${unassigned < 0 ? 'text-red-400' : 'text-slate-400'}`}
            aria-live="polite"
          >
            {unassigned < 0
              ? `$${Math.abs(unassigned).toFixed(2)} de exceso`
              : `$${unassigned.toFixed(2)} sin asignar`}
          </p>
          {hasValidationError && (
            <p role="alert" className="text-sm text-red-400 mt-1">
              La suma de categorías supera el presupuesto global
            </p>
          )}
        </div>

        {/* Categorías */}
        <div>
          <h2 className="text-sm font-medium text-slate-300 mb-3">Por categoría</h2>
          <div className="flex flex-col gap-2">
            {tags.map((tag) => (
              <div
                key={tag.id}
                className="flex items-center gap-3 bg-slate-800 px-4 py-3 rounded-xl"
              >
                <DynamicIcon name={tag.icon} />
                <span className="flex-1 text-sm text-white truncate">{getTagLabel(tag)}</span>
                <div className="w-28 flex-shrink-0">
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={categoryBudgets[tag.id] ?? '0'}
                    onChange={(e) =>
                      setCategoryBudgets((prev) => ({ ...prev, [tag.id]: e.target.value }))
                    }
                    className="bg-slate-700 border-slate-600 text-white text-sm h-8 text-right"
                    aria-label={`Presupuesto para ${getTagLabel(tag)}`}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {saveError && (
          <p role="alert" className="text-sm text-red-400 text-center">
            {saveError}
          </p>
        )}
      </div>

      <div className="fixed bottom-16 left-0 right-0 max-w-md mx-auto px-4 pb-3">
        <Button
          onClick={() => void handleSave()}
          disabled={hasValidationError || isPending}
          className="w-full h-12 text-base font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50"
        >
          {isPending ? 'Guardando...' : 'Guardar'}
        </Button>
      </div>
    </div>
  )
}
