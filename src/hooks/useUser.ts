import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { userStore } from '@/lib/storage'
import { QUERY_KEYS } from '@/constants/queryKeys'
import type { UserProfile } from '@/types/user.types'

export function useUser() {
  return useQuery<UserProfile | null>({
    queryKey: QUERY_KEYS.user,
    queryFn: async () => {
      if (!navigator.onLine) {
        const cached = await userStore.getItem<UserProfile>('profile')
        return cached
      }

      const response = await api.get<{ success: boolean; data: UserProfile }>('/api/user')
      const user = response.data.data
      await userStore.setItem('profile', user)
      return user
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 24 * 60 * 60 * 1000,
    networkMode: 'offlineFirst',
  })
}
