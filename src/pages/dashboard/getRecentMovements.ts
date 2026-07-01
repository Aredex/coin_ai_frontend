import type { Movement } from '@/types/movement.types'

/**
 * Ordena por `updatedAt` (creación/edición real) en vez de por `date` (día),
 * que empata cuando hay varios movimientos el mismo día (DASH-08).
 */
export function getRecentMovements(movements: Movement[], limit = 5): Movement[] {
  return [...movements]
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, limit)
}
