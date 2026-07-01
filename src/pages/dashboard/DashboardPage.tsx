import { useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Bell } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import MovementCard from '@/components/shared/MovementCard'
import LoadingSpinner from '@/components/shared/LoadingSpinner'
import TagBadge from '@/components/shared/TagBadge'
import { useUser } from '@/hooks/useUser'
import { useTags } from '@/hooks/useTags'
import { useMovements } from '@/hooks/useMovements'
import { getRecentMovements } from './getRecentMovements'
import type { Movement } from '@/types/movement.types'
import type { Tag } from '@/types/tag.types'

const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
]

function getProgressColor(percent: number): string {
  if (percent >= 90) return 'bg-red-500'
  if (percent >= 70) return 'bg-yellow-500'
  return 'bg-emerald-500'
}

function filterMovementsByMonth(movements: Movement[], year: number, month: number): Movement[] {
  return movements.filter((m) => {
    const d = new Date(m.date)
    return d.getFullYear() === year && d.getMonth() === month
  })
}

function calcSpentForTag(movements: Movement[], tagId: string): number {
  return movements
    .filter((m) => m.type === 'expense')
    .reduce((sum, m) => {
      const taggedItems = m.items.filter((item) => item.tags.some((t) => t.id === tagId))
      const itemsTotal = taggedItems.reduce((s, item) => s + item.price * item.quantity, 0)
      return sum + itemsTotal
    }, 0)
}

interface CategoryProgressProps {
  tag: Tag
  spent: number
}

function CategoryProgress({ tag, spent }: CategoryProgressProps) {
  const budget = tag.categoryBudget ?? 0
  const percent = budget > 0 ? Math.min((spent / budget) * 100, 100) : 0

  return (
    <div className="flex flex-col items-center gap-1 min-w-[72px]">
      <TagBadge tag={tag} size="sm" />
      {budget > 0 && (
        <div className="w-full">
          <div className={`h-1 rounded-full ${getProgressColor(percent)}`} style={{ width: `${percent}%` }} />
          <div className="h-1 rounded-full bg-slate-700 -mt-1" />
        </div>
      )}
    </div>
  )
}

export default function DashboardPage() {
  const now = new Date()
  const [currentYear, setCurrentYear] = useState(now.getFullYear())
  const [currentMonth, setCurrentMonth] = useState(now.getMonth())

  const { data: user, isLoading: isLoadingUser } = useUser()
  const { data: tags = [], isLoading: isLoadingTags } = useTags()
  const { data: movementsData, isLoading: isLoadingMovements } = useMovements({ page: 1, limit: 100 })

  const allMovements = movementsData?.data ?? []

  const monthMovements = useMemo(
    () => filterMovementsByMonth(allMovements, currentYear, currentMonth),
    [allMovements, currentYear, currentMonth],
  )

  const recentMovements = useMemo(() => getRecentMovements(monthMovements, 5), [monthMovements])

  const totalSpent = useMemo(
    () => monthMovements.filter((m) => m.type === 'expense').reduce((s, m) => s + m.totalAmount, 0),
    [monthMovements],
  )

  const globalBudget = user?.globalBudget ?? 0
  const budgetPercent = globalBudget > 0 ? Math.min((totalSpent / globalBudget) * 100, 100) : 0
  const currency = user?.currency ?? 'USD'

  const tagsWithBudget = tags.filter((t) => (t.categoryBudget ?? 0) > 0)

  const userFirstName = user?.email ? user.email.split('@')[0] : null

  const goToPrevMonth = () => {
    if (currentMonth === 0) {
      setCurrentMonth(11)
      setCurrentYear((y) => y - 1)
    } else {
      setCurrentMonth((m) => m - 1)
    }
  }

  const goToNextMonth = () => {
    const isCurrentMonth = currentMonth === now.getMonth() && currentYear === now.getFullYear()
    if (isCurrentMonth) return
    if (currentMonth === 11) {
      setCurrentMonth(0)
      setCurrentYear((y) => y + 1)
    } else {
      setCurrentMonth((m) => m + 1)
    }
  }

  const isCurrentMonth = currentMonth === now.getMonth() && currentYear === now.getFullYear()
  const isLoading = isLoadingUser || isLoadingTags || isLoadingMovements

  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: 0 }).format(amount)

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <LoadingSpinner size="lg" />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5 px-4 pt-4 pb-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-slate-400">Bienvenido</p>
          <h1 className="text-xl font-semibold text-white">
            {userFirstName ? `Hola, ${userFirstName}` : 'Hola 👋'}
          </h1>
        </div>
        <button
          type="button"
          className="p-2 rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          aria-label="Notificaciones"
        >
          <Bell size={20} />
        </button>
      </div>

      {/* Selector de mes */}
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={goToPrevMonth}
          className="p-1.5 rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          aria-label="Mes anterior"
        >
          <ChevronLeft size={18} />
        </button>
        <span className="text-sm font-medium text-slate-200">
          {MONTH_NAMES[currentMonth]} {currentYear}
        </span>
        <button
          type="button"
          onClick={goToNextMonth}
          disabled={isCurrentMonth}
          className="p-1.5 rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
          aria-label="Mes siguiente"
        >
          <ChevronRight size={18} />
        </button>
      </div>

      {/* Card de Balance Global */}
      <Card className="bg-slate-800 border-slate-700">
        <CardContent className="pt-4">
          {isLoadingUser ? (
            <Skeleton className="h-16 w-full" />
          ) : (
            <>
              <div className="flex items-end justify-between mb-3">
                <div>
                  <p className="text-xs text-slate-400 uppercase tracking-wide">Gastado</p>
                  <p className="text-2xl font-bold text-white">{formatCurrency(totalSpent)}</p>
                </div>
                {globalBudget > 0 && (
                  <div className="text-right">
                    <p className="text-xs text-slate-400">de</p>
                    <p className="text-base font-semibold text-slate-300">{formatCurrency(globalBudget)}</p>
                  </div>
                )}
              </div>
              {globalBudget > 0 && (
                <>
                  <Progress
                    value={budgetPercent}
                    className="h-2 bg-slate-700"
                    indicatorClassName={getProgressColor(budgetPercent)}
                    aria-label={`${Math.round(budgetPercent)}% del presupuesto usado`}
                  />
                  <p className={`mt-1.5 text-xs ${budgetPercent >= 90 ? 'text-red-400' : budgetPercent >= 70 ? 'text-yellow-400' : 'text-emerald-400'}`}>
                    {Math.round(budgetPercent)}% del presupuesto mensual
                  </p>
                </>
              )}
              {globalBudget === 0 && (
                <p className="text-xs text-slate-500 mt-1">
                  <Link to="/settings/budget" className="underline hover:text-slate-300">Configura tu presupuesto</Link>
                </p>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Categorías activas */}
      {tagsWithBudget.length > 0 && (
        <div>
          <p className="text-xs font-medium text-slate-400 uppercase tracking-wide mb-2">Categorías</p>
          <div className="flex gap-3 overflow-x-auto pb-1 no-scrollbar">
            {tagsWithBudget.map((tag) => (
              <CategoryProgress
                key={tag.id}
                tag={tag}
                spent={calcSpentForTag(monthMovements, tag.id)}
              />
            ))}
          </div>
        </div>
      )}

      {/* Últimos movimientos */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-medium text-slate-400 uppercase tracking-wide">Últimos movimientos</p>
          <Link to="/history" className="text-xs text-slate-400 hover:text-white transition-colors">
            Ver todo
          </Link>
        </div>

        {recentMovements.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 gap-2 text-slate-500">
            <p className="text-sm">Sin movimientos este mes</p>
            <Link
              to="/add"
              className="text-sm text-white underline underline-offset-2 hover:text-slate-300 transition-colors"
            >
              Registrar el primero
            </Link>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {recentMovements.map((movement) => (
              <MovementCard key={movement.id} movement={movement} currency={currency} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
