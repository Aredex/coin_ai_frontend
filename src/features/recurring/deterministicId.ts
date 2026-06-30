import { v5 as uuidv5 } from 'uuid'

export const RECURRING_NAMESPACE = 'bf55bd9f-f38e-44d5-9daf-1c3882c0d5f6'
export const MAX_CATCHUP = 366

export function occurrenceDateISO(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export function recurringMovementId(ruleId: string, dateISO: string): string {
  return uuidv5(`${ruleId}:${dateISO}`, RECURRING_NAMESPACE)
}

export function recurringItemId(ruleId: string, dateISO: string, index: number): string {
  return uuidv5(`${ruleId}:${dateISO}:item:${index}`, RECURRING_NAMESPACE)
}

export function advanceDate(date: Date, freq: 'weekly' | 'biweekly' | 'monthly'): Date {
  const y = date.getUTCFullYear()
  const m = date.getUTCMonth()
  const d = date.getUTCDate()

  if (freq === 'weekly') {
    return new Date(Date.UTC(y, m, d + 7))
  }
  if (freq === 'biweekly') {
    return new Date(Date.UTC(y, m, d + 14))
  }
  // monthly: JS normaliza overflow de día (ej. Jan 31 + 1 mes = Mar 3)
  return new Date(Date.UTC(y, m + 1, d))
}
