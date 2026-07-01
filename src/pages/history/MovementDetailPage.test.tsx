import { jest } from '@jest/globals'
import { render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { QUERY_KEYS } from '@/constants/queryKeys'
import type { Movement } from '@/types/movement.types'
import type { PaginatedResponse } from '@/types/api.types'
import type { UserProfile } from '@/types/user.types'

const useMovementsMock = jest.fn()
const useUserMock = jest.fn()
const useMutateMovementMock = jest.fn()

jest.unstable_mockModule('@/hooks/useMovements', () => ({
  useMovements: useMovementsMock,
}))
jest.unstable_mockModule('@/hooks/useUser', () => ({
  useUser: useUserMock,
}))
jest.unstable_mockModule('@/hooks/useMutateMovement', () => ({
  useMutateMovement: useMutateMovementMock,
}))

const { default: MovementDetailPage } = await import('./MovementDetailPage')

const testUser: UserProfile = {
  id: 'u1',
  email: 'user@example.com',
  currency: 'USD',
  globalBudget: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
}

function buildMovement(overrides: Partial<Movement>): Movement {
  return {
    id: 'movement-1',
    type: 'expense',
    description: 'Renta',
    totalAmount: 500,
    date: '2026-06-01T00:00:00.000Z',
    isRecurring: false,
    updatedAt: '2026-06-01T00:00:00.000Z',
    items: [],
    ...overrides,
  }
}

function paginated(movements: Movement[]): PaginatedResponse<Movement> {
  return {
    success: true,
    data: movements,
    meta: { total: movements.length, page: 1, limit: movements.length, totalPages: 1 },
  }
}

function renderDetailPage(queryClient: QueryClient) {
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/history/movement-1']}>
        <Routes>
          <Route path="/history/:id" element={<MovementDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('MovementDetailPage — freshness of cached movement data (Fase 7 QA reopen)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    useUserMock.mockReturnValue({ data: testUser })
    useMutateMovementMock.mockReturnValue({
      deleteMovement: jest.fn(),
      isDeleting: false,
      updateMovement: jest.fn(),
      isUpdating: false,
    })
  })

  it('prefers this page\'s own freshly-fetched query over a stale cached page from another screen', async () => {
    const queryClient = new QueryClient()

    // Simulate History's {page:1,limit:20} query, cached earlier and left
    // stale because it had no active observer when the edit's
    // invalidateQueries ran (default refetchType: 'active').
    const staleMovement = buildMovement({ description: 'Renta (antigua)', totalAmount: 400 })
    queryClient.setQueryData(
      [...QUERY_KEYS.movements, { page: 1, limit: 20 }],
      paginated([staleMovement]),
      { updatedAt: 1000 },
    )

    // This page's own {page:1,limit:100} query — always actively observed
    // by MovementDetailPage, so it's guaranteed fresh after an edit.
    const freshMovement = buildMovement({ description: 'Renta (nueva)', totalAmount: 550 })
    useMovementsMock.mockReturnValue({
      data: paginated([freshMovement]),
      isLoading: false,
    })

    renderDetailPage(queryClient)

    await waitFor(() => {
      expect(screen.getByText('Renta (nueva)')).toBeInTheDocument()
    })
    expect(screen.queryByText('Renta (antigua)')).not.toBeInTheDocument()
  })

  it('falls back to the most recently updated cached page when its own query has not resolved the movement yet', async () => {
    const queryClient = new QueryClient()

    const olderMovement = buildMovement({ description: 'Renta (vieja)', totalAmount: 300 })
    queryClient.setQueryData(
      [...QUERY_KEYS.movements, { page: 1, limit: 20 }],
      paginated([olderMovement]),
      { updatedAt: 1000 },
    )

    const newerMovement = buildMovement({ description: 'Renta (reciente)', totalAmount: 350 })
    queryClient.setQueryData(
      [...QUERY_KEYS.movements, { page: 2, limit: 20 }],
      paginated([newerMovement]),
      { updatedAt: 5000 },
    )

    // This page's own query hasn't resolved the movement (e.g. still
    // loading / outside its window) — the scan across cached pages must
    // pick the freshest match by dataUpdatedAt, not the first one found.
    useMovementsMock.mockReturnValue({ data: undefined, isLoading: false })

    renderDetailPage(queryClient)

    await waitFor(() => {
      expect(screen.getByText('Renta (reciente)')).toBeInTheDocument()
    })
    expect(screen.queryByText('Renta (vieja)')).not.toBeInTheDocument()
  })
})
