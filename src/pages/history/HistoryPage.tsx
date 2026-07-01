import { useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Search, Plus } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import MovementCard from '@/components/shared/MovementCard'
import TagBadge from '@/components/shared/TagBadge'
import { useMovements } from '@/hooks/useMovements'
import { useUser } from '@/hooks/useUser'
import { useTags } from '@/hooks/useTags'
import type { Movement } from '@/types/movement.types'

type TypeFilter = 'all' | 'expense' | 'income'
type DateFilter = 'all' | 'thisMonth' | 'lastMonth' | 'custom'

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

function startOfPreviousMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth() - 1, 1)
}

function dateStringInRange(dateStr: string, start: Date, endExclusive: Date): boolean {
  const day = new Date(dateStr.slice(0, 10))
  return day >= start && day < endExclusive
}

const DAY_LABELS: Record<number, string> = { 0: 'Domingo', 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado' }
const MONTH_LABELS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

function formatDayHeader(dateStr: string): string {
  const date = new Date(dateStr)
  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const diffMs = startOfToday.getTime() - startOfDate.getTime()
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24))

  if (diffDays === 0) return 'Hoy'
  if (diffDays === 1) return 'Ayer'

  const dayName = DAY_LABELS[date.getDay()] ?? ''
  const monthName = MONTH_LABELS[date.getMonth()] ?? ''
  return `${dayName} ${date.getDate()} ${monthName}`
}

function groupByDay(movements: Movement[]): Array<{ label: string; dateKey: string; items: Movement[] }> {
  const groups = new Map<string, Movement[]>()

  for (const m of movements) {
    const key = m.date.slice(0, 10)
    const existing = groups.get(key)
    if (existing) {
      existing.push(m)
    } else {
      groups.set(key, [m])
    }
  }

  return Array.from(groups.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([dateKey, items]) => ({
      dateKey,
      label: formatDayHeader(dateKey),
      items: items.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
    }))
}

export default function HistoryPage() {
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([])
  const [dateFilter, setDateFilter] = useState<DateFilter>('all')
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [page, setPage] = useState(1)
  const [accumulatedMovements, setAccumulatedMovements] = useState<Movement[]>([])
  const [hasLoadedMore, setHasLoadedMore] = useState(false)

  const { data: user } = useUser()
  const { data: tags = [] } = useTags()
  const { data: movementsData, isLoading, isFetching } = useMovements({ page, limit: 20 })

  const toggleTagFilter = (tagId: string) => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId],
    )
  }

  const toggleDateFilter = (filter: DateFilter) => {
    setDateFilter((prev) => (prev === filter ? 'all' : filter))
  }

  const currency = user?.currency ?? 'USD'
  const meta = movementsData?.meta

  // Acumula páginas (append)
  const allLoaded = useMemo(() => {
    const current = movementsData?.data ?? []
    if (!hasLoadedMore) return current
    const ids = new Set(accumulatedMovements.map((m) => m.id))
    const newOnes = current.filter((m) => !ids.has(m.id))
    return [...accumulatedMovements, ...newOnes]
  }, [movementsData, accumulatedMovements, hasLoadedMore])

  // Filtro local: tipo + tags + fecha + búsqueda se combinan con AND
  const filtered = useMemo(() => {
    const now = new Date()
    const thisMonthStart = startOfMonth(now)
    const nextMonthStart = new Date(now.getFullYear(), now.getMonth() + 1, 1)
    const lastMonthStart = startOfPreviousMonth(now)

    return allLoaded.filter((m) => {
      if (typeFilter !== 'all' && m.type !== typeFilter) return false

      if (selectedTagIds.length > 0) {
        const movementTagIds = new Set(m.items.flatMap((i) => i.tags.map((t) => t.id)))
        const hasSelectedTag = selectedTagIds.some((id) => movementTagIds.has(id))
        if (!hasSelectedTag) return false
      }

      if (dateFilter === 'thisMonth' && !dateStringInRange(m.date, thisMonthStart, nextMonthStart)) {
        return false
      }
      if (dateFilter === 'lastMonth' && !dateStringInRange(m.date, lastMonthStart, thisMonthStart)) {
        return false
      }
      if (dateFilter === 'custom' && customStart && customEnd) {
        const start = new Date(customStart)
        const endExclusive = new Date(customEnd)
        endExclusive.setDate(endExclusive.getDate() + 1)
        if (!dateStringInRange(m.date, start, endExclusive)) return false
      }

      if (search.trim()) {
        const q = search.toLowerCase()
        if (!(m.description ?? '').toLowerCase().includes(q)) return false
      }

      return true
    })
  }, [allLoaded, typeFilter, search, selectedTagIds, dateFilter, customStart, customEnd])

  const grouped = useMemo(() => groupByDay(filtered), [filtered])

  const canLoadMore = meta ? page < meta.totalPages : false

  const handleLoadMore = () => {
    setAccumulatedMovements(allLoaded)
    setHasLoadedMore(true)
    setPage((p) => p + 1)
  }

  return (
    <div className="flex flex-col gap-4 px-4 pt-4 pb-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-white">Historial</h1>
      </div>

      {/* Búsqueda */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-slate-500" aria-hidden="true" />
        <Input
          type="search"
          placeholder="Buscar movimientos..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9 bg-slate-800 border-slate-700 text-white placeholder:text-slate-500"
          aria-label="Buscar movimientos"
        />
      </div>

      {/* Chips de filtro por tipo */}
      <div className="flex gap-2" role="group" aria-label="Filtrar por tipo">
        {(['all', 'expense', 'income'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setTypeFilter(f)}
            aria-pressed={typeFilter === f}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-all ${
              typeFilter === f
                ? 'bg-primary text-primary-foreground'
                : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            {f === 'all' ? 'Todos' : f === 'expense' ? 'Gastos' : 'Ingresos'}
          </button>
        ))}
      </div>

      {/* Chips de filtro por fecha */}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por fecha">
        {(
          [
            { key: 'thisMonth', label: 'Este mes' },
            { key: 'lastMonth', label: 'Mes anterior' },
            { key: 'custom', label: 'Custom' },
          ] as const
        ).map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => toggleDateFilter(key)}
            aria-pressed={dateFilter === key}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-all ${
              dateFilter === key
                ? 'bg-primary text-primary-foreground'
                : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {dateFilter === 'custom' && (
        <div className="flex gap-2">
          <Input
            type="date"
            aria-label="Fecha desde"
            value={customStart}
            onChange={(e) => setCustomStart(e.target.value)}
            className="bg-slate-800 border-slate-700 text-white"
          />
          <Input
            type="date"
            aria-label="Fecha hasta"
            value={customEnd}
            onChange={(e) => setCustomEnd(e.target.value)}
            className="bg-slate-800 border-slate-700 text-white"
          />
        </div>
      )}

      {/* Chips de filtro por tag */}
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por categoría">
          {tags.map((tag) => (
            <TagBadge
              key={tag.id}
              tag={tag}
              selected={selectedTagIds.includes(tag.id)}
              size="sm"
              onClick={() => toggleTagFilter(tag.id)}
            />
          ))}
        </div>
      )}

      {/* Loading inicial */}
      {isLoading && (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-16 rounded-lg bg-slate-800" />
          ))}
        </div>
      )}

      {/* Lista agrupada */}
      {!isLoading && grouped.length === 0 && (
        <div className="flex flex-col items-center justify-center py-16 gap-3 text-center">
          <p className="text-slate-500 text-sm">No hay movimientos para este período</p>
          <Link
            to="/add"
            className="flex items-center gap-1.5 text-sm text-white underline underline-offset-2 hover:text-slate-300 transition-colors"
          >
            <Plus size={14} />
            Añadir movimiento
          </Link>
        </div>
      )}

      {!isLoading && grouped.length > 0 && (
        <div className="flex flex-col gap-4">
          {grouped.map((group) => (
            <div key={group.dateKey}>
              <p className="text-xs font-medium text-slate-400 uppercase tracking-wide mb-2">
                {group.label}
              </p>
              <div className="flex flex-col gap-2">
                {group.items.map((movement) => (
                  <MovementCard key={movement.id} movement={movement} currency={currency} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Cargar más */}
      {!isLoading && canLoadMore && (
        <button
          type="button"
          onClick={handleLoadMore}
          disabled={isFetching}
          className="w-full py-3 text-sm text-slate-400 hover:text-white transition-colors disabled:opacity-50"
        >
          {isFetching ? 'Cargando...' : 'Cargar más'}
        </button>
      )}
    </div>
  )
}
