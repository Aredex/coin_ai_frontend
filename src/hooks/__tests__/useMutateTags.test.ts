import { jest } from '@jest/globals'
import { renderHook, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import React from 'react'
import type { TagFormData } from '@/schemas/tag.schema'
import type { Tag } from '@/types/tag.types'

// --- Mocks (deben declararse ANTES de los imports dinámicos) ---
const postMock = jest.fn()
const setItemMock = jest.fn()
const removeItemMock = jest.fn()
const enqueueMock = jest.fn()

jest.unstable_mockModule('@/lib/api', () => ({
  api: { post: postMock },
}))

jest.unstable_mockModule('@/lib/storage', () => ({
  movementsStore: { setItem: jest.fn(), getItem: jest.fn(), removeItem: jest.fn() },
  tagsStore: {
    setItem: setItemMock,
    getItem: jest.fn(),
    removeItem: removeItemMock,
  },
  userStore: { setItem: jest.fn(), getItem: jest.fn() },
  syncStore: { setItem: jest.fn(), getItem: jest.fn() },
  recurringStore: { setItem: jest.fn(), getItem: jest.fn() },
  SYNC_QUEUE_KEY: 'sync_queue',
}))

jest.unstable_mockModule('@/features/sync/useSyncQueue', () => ({
  useSyncQueue: () => ({
    enqueue: enqueueMock,
    getQueue: jest.fn(),
    clearQueue: jest.fn(),
    clearItems: jest.fn(),
  }),
}))

jest.unstable_mockModule('@/features/sync/buildSyncPayload', () => ({
  buildSyncPayload: (actions: unknown[]) => ({
    movements: [],
    items: [],
    tags: actions
      .filter((a: unknown) => (a as { type: string }).type === 'tag')
      .map((a: unknown) => (a as { payload: unknown }).payload),
    item_tags: [],
    recurring_rules: [],
  }),
}))

jest.unstable_mockModule('uuid', () => ({
  v4: jest.fn(() => 'test-uuid-tag-abc123'),
}))

// Importación dinámica DESPUÉS de los mocks
const { useMutateTags } = await import('../useMutateTags')

// --- Helpers ---
function setNavigatorOnLine(value: boolean): void {
  Object.defineProperty(navigator, 'onLine', {
    value,
    configurable: true,
    writable: true,
  })
  window.dispatchEvent(new Event(value ? 'online' : 'offline'))
}

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false, networkMode: 'offlineFirst' },
    },
  })
  const wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children)
  return { queryClient, wrapper }
}

const sampleTagFormData: TagFormData = {
  name: 'Mascotas',
  icon: 'Dog',
  categoryBudget: 50,
}

const sampleTag: Tag = {
  id: 'tag-1',
  name: 'Comida',
  icon: 'Utensils',
  isCustom: false,
  categoryBudget: 100,
  updatedAt: '2026-06-30T00:00:00.000Z',
}

describe('useMutateTags', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    setItemMock.mockResolvedValue(undefined)
    removeItemMock.mockResolvedValue(undefined)
    enqueueMock.mockResolvedValue(undefined)
    postMock.mockResolvedValue({ data: { success: true } })
  })

  afterEach(() => {
    setNavigatorOnLine(true)
  })

  describe('createTag', () => {
    it('llama api.post /api/sync con el tag cuando está online', async () => {
      setNavigatorOnLine(true)
      const { wrapper } = createWrapper()
      const { result } = renderHook(() => useMutateTags(), { wrapper })

      await act(async () => {
        await result.current.createTag(sampleTagFormData)
      })

      expect(postMock).toHaveBeenCalledTimes(1)
      expect(postMock).toHaveBeenCalledWith(
        '/api/sync',
        expect.objectContaining({
          tags: expect.arrayContaining([
            expect.objectContaining({
              id: 'test-uuid-tag-abc123',
              name: 'Mascotas',
              is_custom: true,
              category_budget: 50,
            }),
          ]),
        }),
      )
    })

    it('encola en syncStore y NO llama api.post cuando está offline', async () => {
      const { wrapper } = createWrapper()
      const { result } = renderHook(() => useMutateTags(), { wrapper })
      setNavigatorOnLine(false)

      await act(async () => {
        await result.current.createTag(sampleTagFormData)
      })

      expect(postMock).not.toHaveBeenCalled()
      expect(enqueueMock).toHaveBeenCalledTimes(1)
    })
  })

  describe('D6 — invalidación de queries antes de resolver la mutación', () => {
    it('createTag espera invalidateQueries antes de resolver', async () => {
      setNavigatorOnLine(true)
      const { queryClient, wrapper } = createWrapper()
      let invalidateSettled = false
      jest.spyOn(queryClient, 'invalidateQueries').mockImplementation(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20))
        invalidateSettled = true
      })

      const { result } = renderHook(() => useMutateTags(), { wrapper })

      await act(async () => {
        await result.current.createTag(sampleTagFormData)
      })

      expect(invalidateSettled).toBe(true)
    })

    it('deleteTag espera invalidateQueries antes de resolver', async () => {
      setNavigatorOnLine(true)
      const { queryClient, wrapper } = createWrapper()
      let invalidateSettled = false
      jest.spyOn(queryClient, 'invalidateQueries').mockImplementation(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20))
        invalidateSettled = true
      })

      const { result } = renderHook(() => useMutateTags(), { wrapper })

      await act(async () => {
        await result.current.deleteTag('tag-1')
      })

      expect(invalidateSettled).toBe(true)
    })

    it('updateCategoryBudgets espera invalidateQueries antes de resolver', async () => {
      setNavigatorOnLine(true)
      const { queryClient, wrapper } = createWrapper()
      let invalidateSettled = false
      jest.spyOn(queryClient, 'invalidateQueries').mockImplementation(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20))
        invalidateSettled = true
      })

      const { result } = renderHook(() => useMutateTags(), { wrapper })

      await act(async () => {
        await result.current.updateCategoryBudgets([{ ...sampleTag, categoryBudget: 200 }])
      })

      expect(invalidateSettled).toBe(true)
    })
  })
})
