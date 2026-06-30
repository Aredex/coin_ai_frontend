export type SyncAction = {
  id: string
  action: 'upsert' | 'delete'
  type: 'movement' | 'tag' | 'recurring_rule'
  payload: unknown
  timestamp: string
  // Opcional: presente solo en movimientos recurrentes generados por lazy-sync (T6.3)
  items?: unknown[]
  item_tags?: unknown[]
}

export type SyncQueue = SyncAction[]
