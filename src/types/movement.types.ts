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
  updatedAt: string
  items: Item[]
}
