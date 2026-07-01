import { useMemo, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { ChevronLeft, Repeat2, AlertTriangle } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import AmountDisplay from '@/components/shared/AmountDisplay'
import TagBadge from '@/components/shared/TagBadge'
import LoadingSpinner from '@/components/shared/LoadingSpinner'
import { useMovements } from '@/hooks/useMovements'
import { useUser } from '@/hooks/useUser'
import { useMutateMovement } from '@/hooks/useMutateMovement'
import { QUERY_KEYS } from '@/constants/queryKeys'
import type { PaginatedResponse } from '@/types/api.types'
import type { Movement } from '@/types/movement.types'

const MONTH_NAMES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]

function formatFullDate(dateStr: string): string {
  const d = new Date(dateStr)
  return `${d.getDate()} de ${MONTH_NAMES[d.getMonth()] ?? ''} de ${d.getFullYear()}`
}

export default function MovementDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const { data: user } = useUser()
  // Fetch with limit 100 (contract max). Cache may already have the movement
  // from another page — checked first to avoid an unnecessary fetch.
  const { data: movementsData, isLoading } = useMovements({ page: 1, limit: 100 })
  const { deleteMovement, isDeleting } = useMutateMovement()

  const [showDeleteDialog, setShowDeleteDialog] = useState(false)

  const currency = user?.currency ?? 'USD'

  // Search all cached movement pages (prefix match on QUERY_KEYS.movements)
  // for an instant paint while this page's own query is still in flight.
  // Multiple cached pages can contain the same id (e.g. History's
  // {page:1,limit:20} and this page's own {page:1,limit:100}) — after an
  // edit, `invalidateQueries` only refetches *actively observed* queries
  // (default `refetchType: 'active'`), so a page with no mounted observer
  // at invalidation time keeps a stale snapshot instead of refetching.
  // `getQueriesData` has no freshness ordering, so picking the first match
  // could silently render that stale snapshot — compare `dataUpdatedAt`
  // and keep the most recently updated candidate instead (QA regression,
  // Fase 7 reopen).
  const cachedMovement = useMemo(() => {
    const allPages = queryClient.getQueriesData<PaginatedResponse<Movement>>({
      queryKey: QUERY_KEYS.movements,
    })
    let best: { movement: Movement; updatedAt: number } | undefined
    for (const [key, page] of allPages) {
      const found = page?.data.find((m) => m.id === id)
      if (!found) continue
      const updatedAt = queryClient.getQueryState(key)?.dataUpdatedAt ?? 0
      if (!best || updatedAt > best.updatedAt) {
        best = { movement: found, updatedAt }
      }
    }
    return best?.movement
  }, [queryClient, id])

  // This page's own {page:1,limit:100} query always wins once it resolves:
  // it's actively observed by this component, so `invalidateQueries` after
  // an edit always refetches it — unlike `cachedMovement`, which can be
  // stuck with a stale snapshot from a page that wasn't mounted at
  // invalidation time. `cachedMovement` is only used before `movementsData`
  // has loaded (instant paint) or if the id falls outside the 100-item window.
  const movement = useMemo(
    () => movementsData?.data.find((m) => m.id === id) ?? cachedMovement,
    [movementsData, cachedMovement, id],
  )

  const dedupedTags = useMemo(() => {
    if (!movement) return []
    const seen = new Set<string>()
    return movement.items
      .flatMap((item) => item.tags)
      .filter((tag) => {
        if (seen.has(tag.id)) return false
        seen.add(tag.id)
        return true
      })
  }, [movement])

  const handleDelete = async () => {
    if (!id) return
    await deleteMovement(id)
    void navigate('/history')
  }

  const handleEdit = () => {
    void navigate('/add/manual', { state: { movement } })
  }

  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount)

  // Show spinner only when no cached data is available and we're still fetching
  if (!cachedMovement && isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <LoadingSpinner size="lg" />
      </div>
    )
  }

  if (!movement) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] px-6 gap-4 text-center">
        <AlertTriangle className="size-10 text-yellow-500" aria-hidden="true" />
        <p className="text-white font-medium">Movimiento no encontrado</p>
        <Button
          variant="outline"
          className="border-slate-600 text-white hover:bg-slate-800"
          onClick={() => void navigate('/history')}
        >
          Volver al historial
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col min-h-full">
      {/* Header */}
      <div className="flex items-center gap-3 px-4 pt-4 pb-2">
        <button
          type="button"
          onClick={() => void navigate(-1)}
          className="p-2 -ml-2 rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          aria-label="Volver"
        >
          <ChevronLeft size={20} />
        </button>
        <h1 className="text-base font-semibold text-white truncate flex-1">
          {movement.description ?? 'Sin descripción'}
        </h1>
      </div>

      <div className="flex flex-col gap-5 px-4 pb-8">
        {/* Monto grande */}
        <div className="flex flex-col items-center py-6 gap-1">
          <AmountDisplay
            amount={movement.totalAmount}
            type={movement.type}
            currency={currency}
            className="text-4xl font-bold"
          />
          <span className={`text-xs uppercase tracking-widest font-medium ${movement.type === 'income' ? 'text-emerald-500' : 'text-red-500'}`}>
            {movement.type === 'income' ? 'Ingreso' : 'Gasto'}
          </span>
        </div>

        {/* Metadatos */}
        <div className="bg-slate-800 rounded-xl divide-y divide-slate-700">
          <div className="flex justify-between items-center px-4 py-3">
            <span className="text-sm text-slate-400">Fecha</span>
            <span className="text-sm text-white">{formatFullDate(movement.date)}</span>
          </div>
          {movement.isRecurring && (
            <div className="flex justify-between items-center px-4 py-3">
              <span className="text-sm text-slate-400">Recurrente</span>
              <span className="flex items-center gap-1 text-sm text-emerald-400">
                <Repeat2 size={14} aria-hidden="true" />
                Sí
              </span>
            </div>
          )}
        </div>

        {/* Tags */}
        {dedupedTags.length > 0 && (
          <div>
            <p className="text-xs font-medium text-slate-400 uppercase tracking-wide mb-2">Categorías</p>
            <div className="flex flex-wrap gap-2">
              {dedupedTags.map((tag) => (
                <TagBadge key={tag.id} tag={tag} size="md" />
              ))}
            </div>
          </div>
        )}

        {/* Ítems */}
        {movement.items.length > 0 && (
          <div>
            <p className="text-xs font-medium text-slate-400 uppercase tracking-wide mb-2">Ítems</p>
            <div className="bg-slate-800 rounded-xl divide-y divide-slate-700 overflow-hidden">
              {movement.items.map((item) => (
                <div key={item.id} className="flex justify-between items-center px-4 py-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-white truncate">{item.name}</p>
                    <p className="text-xs text-slate-400">
                      {item.quantity} × {formatCurrency(item.price)}
                    </p>
                  </div>
                  <span className="text-sm font-semibold text-white ml-3">
                    {formatCurrency(item.price * item.quantity)}
                  </span>
                </div>
              ))}
              <div className="flex justify-between items-center px-4 py-3 bg-slate-700/50">
                <span className="text-sm font-semibold text-slate-300">Total</span>
                <span className="text-sm font-bold text-white">
                  {formatCurrency(movement.totalAmount)}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Acciones */}
        <div className="flex flex-col gap-3 pt-2">
          <Button
            type="button"
            onClick={handleEdit}
            variant="outline"
            className="w-full border-slate-700 text-white hover:bg-slate-800"
          >
            Editar
          </Button>
          <Button
            type="button"
            onClick={() => setShowDeleteDialog(true)}
            variant="outline"
            className="w-full border-red-800 text-red-400 hover:bg-red-950/30"
          >
            Eliminar
          </Button>
        </div>
      </div>

      {/* Dialog de confirmación de eliminación */}
      <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <DialogContent className="bg-slate-800 border-slate-700 text-white max-w-xs mx-auto">
          <DialogHeader>
            <DialogTitle>¿Eliminar movimiento?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-slate-400">
            Esta acción no se puede deshacer. El movimiento será eliminado permanentemente.
          </p>
          <DialogFooter className="flex gap-2 mt-2">
            <Button
              variant="outline"
              className="flex-1 border-slate-600 text-slate-300 hover:bg-slate-700"
              onClick={() => setShowDeleteDialog(false)}
              disabled={isDeleting}
            >
              Cancelar
            </Button>
            <Button
              className="flex-1 bg-red-600 hover:bg-red-500 text-white"
              onClick={handleDelete}
              disabled={isDeleting}
            >
              {isDeleting ? (
                <span className="flex items-center gap-1">
                  <LoadingSpinner size="sm" /> Eliminando...
                </span>
              ) : (
                'Eliminar'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
