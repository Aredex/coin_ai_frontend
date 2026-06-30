import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { tagsStore } from '@/lib/storage'
import { QUERY_KEYS } from '@/constants/queryKeys'
import type { Tag } from '@/types/tag.types'

const TAGS_STORE_KEY = 'tags_list'

export function useTags() {
  return useQuery<Tag[]>({
    queryKey: QUERY_KEYS.tags,
    queryFn: async () => {
      if (!navigator.onLine) {
        const cached = await tagsStore.getItem<Tag[]>(TAGS_STORE_KEY)
        return cached ?? []
      }

      const response = await api.get<{ success: boolean; data: Tag[] }>('/api/tags')
      const tags = response.data.data
      await tagsStore.setItem(TAGS_STORE_KEY, tags)
      return tags
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 24 * 60 * 60 * 1000,
    networkMode: 'offlineFirst',
  })
}
