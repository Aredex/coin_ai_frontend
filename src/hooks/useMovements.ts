import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { movementsStore } from '@/lib/storage'
import { QUERY_KEYS } from '@/constants/queryKeys'
import type { Movement } from '@/types/movement.types'
import type { PaginatedResponse } from '@/types/api.types'

interface UseMovementsParams {
  page?: number
  limit?: number
  type?: 'income' | 'expense'
  startDate?: string
  endDate?: string
}

export function useMovements(params: UseMovementsParams = {}) {
  const { page = 1, limit = 20, type, startDate, endDate } = params
  const storeKey = `movements_page_${page}_${limit}_${type ?? ''}_${startDate ?? ''}_${endDate ?? ''}`

  return useQuery<PaginatedResponse<Movement>>({
    queryKey: [...QUERY_KEYS.movements, params],
    queryFn: async () => {
      if (!navigator.onLine) {
        const cached = await movementsStore.getItem<PaginatedResponse<Movement>>(storeKey)
        if (cached) return cached
        return { success: true, data: [], meta: { total: 0, page, limit, totalPages: 0 } }
      }

      const searchParams = new URLSearchParams()
      searchParams.set('page', String(page))
      searchParams.set('limit', String(limit))
      if (type) searchParams.set('type', type)
      if (startDate) searchParams.set('startDate', startDate)
      if (endDate) searchParams.set('endDate', endDate)

      try {
        const response = await api.get<PaginatedResponse<Movement>>(
          `/api/movements?${searchParams.toString()}`,
        )
        const result = response.data
        await movementsStore.setItem(storeKey, result)
        return result
      } catch (error: unknown) {
        // Backend caído con navigator.onLine === true: cae a la caché local
        // en vez de propagar el error (misma resiliencia que el caso offline).
        const cached = await movementsStore.getItem<PaginatedResponse<Movement>>(storeKey)
        if (cached) return cached
        throw error
      }
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 24 * 60 * 60 * 1000,
    networkMode: 'offlineFirst',
  })
}
