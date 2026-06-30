import type { SyncAction } from '@/types/sync.types'

export type SyncPayload = {
  movements: unknown[]
  items: unknown[]
  tags: unknown[]
  item_tags: unknown[]
  recurring_rules: unknown[]
}

export function buildSyncPayload(actions: SyncAction[]): SyncPayload {
  // Colapsar por id: para cada id, quedarse con la acción de timestamp más reciente (T5.4)
  const byId = new Map<string, SyncAction>()
  for (const action of actions) {
    const existing = byId.get(action.id)
    if (!existing || action.timestamp > existing.timestamp) {
      byId.set(action.id, action)
    }
  }
  const collapsed = Array.from(byId.values())

  const movements: unknown[] = []
  const items: unknown[] = []
  const tags: unknown[] = []
  const item_tags: unknown[] = []
  const recurring_rules: unknown[] = []

  for (const action of collapsed) {
    if (action.type === 'movement') {
      if (action.action === 'delete') {
        movements.push({
          ...(action.payload as Record<string, unknown>),
          deleted_at: action.timestamp,
          updated_at: action.timestamp, // garantizar que LWW no ignore el soft-delete
        })
      } else {
        movements.push(action.payload)
      }
      // Aplanar items e item_tags embebidos (movimientos recurrentes T6.3)
      if (action.items) {
        items.push(...action.items)
      }
      if (action.item_tags) {
        item_tags.push(...action.item_tags)
      }
    } else if (action.type === 'tag') {
      if (action.action === 'delete') {
        tags.push({
          ...(action.payload as Record<string, unknown>),
          deleted_at: action.timestamp,
          updated_at: action.timestamp, // garantizar que LWW no ignore el soft-delete
        })
      } else {
        tags.push(action.payload)
      }
    } else if (action.type === 'recurring_rule') {
      recurring_rules.push(action.payload)
    }
  }

  return {
    movements,
    items,
    tags,
    item_tags,
    recurring_rules,
  }
}
