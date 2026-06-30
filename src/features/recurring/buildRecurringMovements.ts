import type { SyncAction } from '@/types/sync.types'
import {
  occurrenceDateISO,
  recurringMovementId,
  recurringItemId,
  advanceDate,
  MAX_CATCHUP,
} from './deterministicId'

type Frequency = 'weekly' | 'biweekly' | 'monthly'

interface TemplateItem {
  name: string
  price: number
  quantity: number
  tags: string[]
}

interface MovementTemplate {
  type: string
  description: string
  total_amount: number
  items: TemplateItem[]
}

interface RecurringRule {
  id: string
  executionType: 'auto' | 'manual'
  frequency: Frequency
  nextExecutionDate: string
  deletedAt: string | null
  movementTemplate: MovementTemplate
}

function parseDateUTC(dateStr: string): Date {
  const dateOnly = dateStr.slice(0, 10)
  const [year, month, day] = dateOnly.split('-').map(Number) as [number, number, number]
  return new Date(Date.UTC(year, month - 1, day))
}

function toLowerBoundISO(lastSyncDate: Date | string | null): string | null {
  if (lastSyncDate === null || lastSyncDate === undefined) return null
  if (lastSyncDate instanceof Date) return occurrenceDateISO(lastSyncDate)
  return (lastSyncDate as string).slice(0, 10)
}

export function buildRecurringMovements(
  rules: RecurringRule[],
  lastSyncDate: Date | string | null,
  now: Date,
): SyncAction[] {
  const lowerBound = toLowerBoundISO(lastSyncDate)
  const actions: SyncAction[] = []

  for (const rule of rules) {
    if (rule.executionType !== 'auto' || rule.deletedAt !== null) {
      continue
    }

    let currentDate = parseDateUTC(rule.nextExecutionDate)
    let count = 0

    while (currentDate < now && count < MAX_CATCHUP) {
      const dateISO = occurrenceDateISO(currentDate)

      if (!lowerBound || dateISO > lowerBound) {
        const movementId = recurringMovementId(rule.id, dateISO)
        const timestamp = now.toISOString()

        const occurrenceItems = rule.movementTemplate.items.map((item, index) => ({
          id: recurringItemId(rule.id, dateISO, index),
          movement_id: movementId,
          name: item.name,
          price: item.price,
          quantity: item.quantity,
          updated_at: timestamp,
        }))

        const occurrenceItemTags = rule.movementTemplate.items.flatMap((item, index) =>
          item.tags.map((tagId) => ({
            item_id: recurringItemId(rule.id, dateISO, index),
            tag_id: tagId,
          })),
        )

        const action: SyncAction = {
          id: movementId,
          action: 'upsert',
          type: 'movement',
          payload: {
            id: movementId,
            type: rule.movementTemplate.type,
            description: rule.movementTemplate.description,
            total_amount: rule.movementTemplate.total_amount,
            date: dateISO,
            is_recurring: true,
            updated_at: timestamp,
          },
          timestamp,
          items: occurrenceItems,
          item_tags: occurrenceItemTags,
        }

        actions.push(action)
      }

      currentDate = advanceDate(currentDate, rule.frequency)
      count++
    }
  }

  return actions
}
