export type SyncAction = {
  id: string
  action: 'upsert' | 'delete'
  type: 'movement' | 'tag' | 'recurring_rule'
  payload: unknown
  timestamp: string
}

export type SyncQueue = SyncAction[]
