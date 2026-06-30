export interface MovementTemplate {
  type: 'income' | 'expense'
  totalAmount: number
  description: string | null
  tagIds: string[]
  items?: Array<{
    id: string
    name: string
    price: number
    quantity: number
    tagIds: string[]
  }>
}

export interface RecurringRule {
  id: string
  movementId: string
  frequency: 'daily' | 'weekly' | 'monthly'
  nextDate: string
  executionType: 'auto' | 'manual'
  isActive: boolean
  templateData: MovementTemplate
  createdAt: string
  updatedAt: string
}
