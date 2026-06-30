import localforage from 'localforage'

export const userStore = localforage.createInstance({ name: 'coinai_user' })
export const movementsStore = localforage.createInstance({ name: 'coinai_movements' })
export const tagsStore = localforage.createInstance({ name: 'coinai_tags' })
export const recurringStore = localforage.createInstance({ name: 'coinai_recurring' })
export const syncStore = localforage.createInstance({ name: 'coinai_sync' })

export const SYNC_QUEUE_KEY = 'sync_queue'
