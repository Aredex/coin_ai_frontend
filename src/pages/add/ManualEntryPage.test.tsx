import { jest } from '@jest/globals'
import { render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import type { Movement } from '@/types/movement.types'
import type { UserProfile } from '@/types/user.types'

const useTagsMock = jest.fn()
const useUserMock = jest.fn()
const useMutateMovementMock = jest.fn()
const recurringStoreGetItemMock = jest.fn()

jest.unstable_mockModule('@/hooks/useTags', () => ({
  useTags: useTagsMock,
}))
jest.unstable_mockModule('@/hooks/useUser', () => ({
  useUser: useUserMock,
}))
jest.unstable_mockModule('@/hooks/useMutateMovement', () => ({
  useMutateMovement: useMutateMovementMock,
}))
jest.unstable_mockModule('@/lib/storage', () => ({
  recurringStore: { getItem: recurringStoreGetItemMock },
  movementsStore: {},
  userStore: {},
  tagsStore: {},
  syncStore: {},
  SYNC_QUEUE_KEY: 'sync_queue',
}))
// Transitively pulled in via <CreateTagDialog> -> useMutateTags -> api,
// which imports the Supabase client (needs Vite's `import.meta.env`,
// unavailable under Jest/ts-jest).
jest.unstable_mockModule('@/lib/api', () => ({
  api: { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() },
}))

const { default: ManualEntryPage } = await import('./ManualEntryPage')

const testUser: UserProfile = {
  id: 'u1',
  email: 'user@example.com',
  currency: 'USD',
  globalBudget: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
}

const recurringMovement: Movement = {
  id: 'movement-1',
  type: 'expense',
  description: 'Renta',
  totalAmount: 500,
  date: '2026-06-01T00:00:00.000Z',
  isRecurring: true,
  updatedAt: '2026-06-01T00:00:00.000Z',
  items: [
    { id: 'item-1', name: 'Renta', price: 500, quantity: 1, tags: [] },
  ],
}

function renderEditPage() {
  const queryClient = new QueryClient()
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter
        initialEntries={[{ pathname: '/add/manual', state: { movement: recurringMovement } }]}
      >
        <Routes>
          <Route path="/add/manual" element={<ManualEntryPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('ManualEntryPage — recurring frequency preload (Fase 7 QA reopen)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    useTagsMock.mockReturnValue({ data: [], isLoading: false })
    useUserMock.mockReturnValue({ data: testUser })
    useMutateMovementMock.mockReturnValue({
      createMovement: jest.fn(),
      updateMovement: jest.fn(),
      isCreating: false,
      isUpdating: false,
    })
  })

  it('shows the translated frequency label ("Semanal") after the async preload sets it, not the placeholder or raw value', async () => {
    recurringStoreGetItemMock.mockResolvedValue([
      {
        id: 'rule-1',
        executionType: 'auto',
        frequency: 'weekly',
        nextExecutionDate: '2026-06-08',
        deletedAt: null,
        movementTemplate: {
          type: 'expense',
          description: 'Renta',
          total_amount: 500,
          items: [{ name: 'Renta', price: 500, quantity: 1, tags: [] }],
        },
      },
    ])

    renderEditPage()

    const trigger = screen.getByLabelText('Frecuencia de recurrencia')

    // Before this fix, Base UI's <Select> locked itself as "uncontrolled"
    // on its first render (value started as `undefined`) and silently
    // ignored the later `setValue('frequency', 'weekly')` from the preload
    // effect — the trigger stayed stuck on the placeholder forever.
    await waitFor(() => {
      expect(trigger).toHaveTextContent('Semanal')
    })
    expect(trigger).not.toHaveTextContent('Selecciona frecuencia')
    expect(trigger).not.toHaveTextContent('weekly')
  })

  it('does not show the raw enum value as a placeholder before the preload resolves', () => {
    // Keep the recurringStore lookup pending so the trigger is inspected at
    // its very first render (uncontrolled-vs-controlled mount instant).
    recurringStoreGetItemMock.mockReturnValue(new Promise(() => {}))

    renderEditPage()

    const trigger = screen.getByLabelText('Frecuencia de recurrencia')
    expect(trigger).toHaveTextContent('Selecciona frecuencia')
  })
})
