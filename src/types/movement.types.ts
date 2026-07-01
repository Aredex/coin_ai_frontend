export interface ItemTag {
  id: string
  name: string
  icon: string
}

export interface Item {
  id: string
  name: string
  price: number
  quantity: number
  tags: ItemTag[]
}

export interface Movement {
  id: string
  type: 'income' | 'expense'
  description: string | null
  totalAmount: number
  date: string
  isRecurring: boolean
  // FK to the RecurringRule that owns/generated this movement (T9.10).
  // Optional for backward compatibility with movements cached locally
  // before this field existed.
  recurringRuleId?: string | null
  updatedAt: string
  items: Item[]
}
