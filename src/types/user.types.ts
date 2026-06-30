export interface UserProfile {
  id: string
  email: string
  currency: string
  globalBudget: number
  categoryBudgets?: Record<string, number>
  createdAt: string
  updatedAt?: string
}
