import { useNavigate } from 'react-router-dom'
import { Card, CardContent } from '@/components/ui/card'
import AmountDisplay from './AmountDisplay'
import TagBadge from './TagBadge'
import type { Movement } from '@/types/movement.types'

interface MovementCardProps {
  movement: Movement
  currency?: string
  onClick?: () => void
}

function formatRelativeDate(dateStr: string): string {
  const date = new Date(dateStr)
  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const diffMs = startOfToday.getTime() - startOfDate.getTime()
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24))

  if (diffDays === 0) return 'Hoy'
  if (diffDays === 1) return 'Ayer'
  if (diffDays === -1) return 'Mañana'

  // T9.7: fechas futuras (diffDays < 0) muestran texto relativo positivo en
  // vez de caer en `Hace ${diffDays} días` con un número negativo sin sentido.
  if (diffDays < 0) {
    const daysAhead = -diffDays
    if (daysAhead < 7) return `En ${daysAhead} días`
    const monthsAhead = Math.max(1, Math.round(daysAhead / 30))
    return `En ${monthsAhead} ${monthsAhead === 1 ? 'mes' : 'meses'}`
  }

  if (diffDays < 7) return `Hace ${diffDays} días`

  return date.toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' })
}

export default function MovementCard({ movement, currency = 'USD', onClick }: MovementCardProps) {
  const navigate = useNavigate()

  const firstTag = movement.items.flatMap((item) => item.tags)[0]

  const handleClick = () => {
    if (onClick) {
      onClick()
    } else {
      void navigate(`/history/${movement.id}`)
    }
  }

  return (
    <button
      type="button"
      className="w-full text-left"
      onClick={handleClick}
      aria-label={`Ver detalle: ${movement.description ?? 'Sin descripción'}`}
    >
      <Card className="hover:ring-primary/30 transition-all">
        <CardContent className="flex items-center gap-3 py-3">
          {/* Tag badge o ícono de fallback */}
          <div className="shrink-0">
            {firstTag ? (
              <TagBadge tag={firstTag} size="sm" />
            ) : (
              <span className="inline-flex size-6 items-center justify-center rounded-full bg-muted text-xs text-muted-foreground">
                #
              </span>
            )}
          </div>

          {/* Descripción y fecha */}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-foreground">
              {movement.description ?? 'Sin descripción'}
            </p>
            <p className="text-xs text-muted-foreground">
              {formatRelativeDate(movement.date)}
            </p>
          </div>

          {/* Monto */}
          <div className="shrink-0">
            <AmountDisplay
              amount={movement.totalAmount}
              type={movement.type}
              currency={currency}
              className="text-sm"
            />
          </div>
        </CardContent>
      </Card>
    </button>
  )
}
