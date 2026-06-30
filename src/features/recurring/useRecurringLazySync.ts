import { useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { recurringStore, userStore, movementsStore } from '@/lib/storage'
import { useSyncQueue } from '@/features/sync/useSyncQueue'
import { buildRecurringMovements } from './buildRecurringMovements'

const RULES_KEY = 'rules'
const WATERMARK_KEY = 'last_recurring_sync_date'

export function useRecurringLazySync(): void {
  const { enqueue } = useSyncQueue()

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event !== 'SIGNED_IN') return

      void (async () => {
        const rules = (await recurringStore.getItem<Parameters<typeof buildRecurringMovements>[0]>(RULES_KEY)) ?? []
        const lastSyncDate = await userStore.getItem<string>(WATERMARK_KEY)

        const now = new Date()
        const occurrences = buildRecurringMovements(rules, lastSyncDate, now)

        if (occurrences.length === 0) return

        for (const occurrence of occurrences) {
          await enqueue(occurrence)
          await movementsStore.setItem(occurrence.id, occurrence.payload)
        }

        await userStore.setItem(WATERMARK_KEY, now.toISOString())
      })()
    })

    return () => subscription.unsubscribe()
  }, [enqueue])
}
