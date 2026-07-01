import { jest } from '@jest/globals'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import type { Movement } from '@/types/movement.types'
import type { UserProfile } from '@/types/user.types'
import type { MovementFormData } from '@/schemas/movement.schema'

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

const {
  default: ManualEntryPage,
  buildRecurringTemplateItems,
  buildRecurringRuleWirePayload,
} = await import('./ManualEntryPage')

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
  recurringRuleId: 'rule-1',
  updatedAt: '2026-06-01T00:00:00.000Z',
  items: [
    { id: 'item-1', name: 'Renta', price: 500, quantity: 1, tags: [] },
  ],
}

function renderEditPage(movement: Movement = recurringMovement) {
  const queryClient = new QueryClient()
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter
        initialEntries={[{ pathname: '/add/manual', state: { movement } }]}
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

describe('ManualEntryPage — precarga de frecuencia por recurringRuleId (T9.10)', () => {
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

  it('precarga la frecuencia por id aunque la descripción del movimiento ya no coincida con la de la regla almacenada (bug fix: editar la descripción ya no rompe el match)', async () => {
    // Arrange: el movimiento fue editado (description "Renta Editada") pero
    // conserva el mismo recurringRuleId con el que fue creado. La regla
    // guardada localmente todavía tiene la description ORIGINAL ("Renta") —
    // antes de este fix, el match best-effort por description hubiera
    // fallado acá.
    const editedMovement: Movement = {
      ...recurringMovement,
      description: 'Renta Editada',
    }
    recurringStoreGetItemMock.mockResolvedValue([
      {
        id: 'rule-1',
        executionType: 'auto',
        frequency: 'monthly',
        nextExecutionDate: '2026-07-01',
        deletedAt: null,
        movementTemplate: {
          type: 'expense',
          description: 'Renta',
          total_amount: 500,
          items: [{ name: 'Renta', price: 500, quantity: 1, tags: [] }],
        },
      },
    ])

    renderEditPage(editedMovement)

    const trigger = screen.getByLabelText('Frecuencia de recurrencia')
    await waitFor(() => {
      expect(trigger).toHaveTextContent('Mensual')
    })
  })

  it('bug fix: cuando el movimiento no tiene recurringRuleId, hace fallback al match viejo por type + description + total_amount', async () => {
    // Arrange: movimiento recurrente "legacy" sin FK (creado antes de T9.10,
    // nunca re-editado). Sin fallback, el selector de frecuencia quedaba
    // vacío para siempre en este caso — la regla ya existe en recurringStore
    // y matchea por type/description/total_amount, así que debe usarse como
    // último recurso.
    const legacyMovement: Movement = {
      ...recurringMovement,
      recurringRuleId: null,
    }

    recurringStoreGetItemMock.mockResolvedValue([
      {
        id: 'rule-1',
        executionType: 'auto',
        frequency: 'monthly',
        nextExecutionDate: '2026-07-01',
        deletedAt: null,
        movementTemplate: {
          type: 'expense',
          description: 'Renta',
          total_amount: 500,
          items: [{ name: 'Renta', price: 500, quantity: 1, tags: [] }],
        },
      },
    ])

    renderEditPage(legacyMovement)

    const trigger = screen.getByLabelText('Frecuencia de recurrencia')
    await waitFor(() => {
      expect(trigger).toHaveTextContent('Mensual')
    })
    expect(recurringStoreGetItemMock).toHaveBeenCalled()
  })

  it('bug fix: sin recurringRuleId, si ninguna regla matchea por type + description + total_amount, no precarga nada', async () => {
    const legacyMovement: Movement = {
      ...recurringMovement,
      recurringRuleId: null,
    }

    recurringStoreGetItemMock.mockResolvedValue([
      {
        id: 'rule-otra',
        executionType: 'auto',
        frequency: 'weekly',
        nextExecutionDate: '2026-07-08',
        deletedAt: null,
        movementTemplate: {
          type: 'expense',
          description: 'Otra descripción',
          total_amount: 999,
          items: [],
        },
      },
    ])

    renderEditPage(legacyMovement)

    const trigger = screen.getByLabelText('Frecuencia de recurrencia')
    await waitFor(() => {
      expect(recurringStoreGetItemMock).toHaveBeenCalled()
    })
    expect(trigger).toHaveTextContent('Selecciona frecuencia')
  })

  it('no precarga la frecuencia cuando ninguna regla almacenada coincide con el recurringRuleId del movimiento (regla borrada/inexistente)', async () => {
    recurringStoreGetItemMock.mockResolvedValue([
      {
        id: 'otra-regla',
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
    await waitFor(() => {
      expect(recurringStoreGetItemMock).toHaveBeenCalled()
    })
    expect(trigger).toHaveTextContent('Selecciona frecuencia')
  })
})

describe('buildRecurringTemplateItems / buildRecurringRuleWirePayload (bug fix — encolado de RecurringRule)', () => {
  describe('buildRecurringTemplateItems', () => {
    it('usa los ítems explícitos del form cuando existen, con los tags seleccionados', () => {
      const items = buildRecurringTemplateItems(
        {
          description: 'Compra semanal',
          totalAmount: 50,
          items: [
            { name: 'Café', price: 3.5, quantity: 2 },
            { name: 'Pan', price: 2, quantity: 1 },
          ],
        },
        ['tag-1', 'tag-2'],
      )

      expect(items).toEqual([
        { name: 'Café', price: 3.5, quantity: 2, tags: ['tag-1', 'tag-2'] },
        { name: 'Pan', price: 2, quantity: 1, tags: ['tag-1', 'tag-2'] },
      ])
    })

    it('genera un ítem sintético a partir de description/totalAmount cuando no hay ítems explícitos', () => {
      const items = buildRecurringTemplateItems(
        { description: 'Renta', totalAmount: 500, items: [] },
        ['tag-1'],
      )

      expect(items).toEqual([{ name: 'Renta', price: 500, quantity: 1, tags: ['tag-1'] }])
    })
  })

  describe('buildRecurringRuleWirePayload', () => {
    it('construye el payload wire-format (snake_case) con el shape esperado por el backend (RecurringRuleSyncDto)', () => {
      const payload = buildRecurringRuleWirePayload({
        id: 'rule-abc',
        type: 'expense',
        description: 'Renta',
        totalAmount: 500,
        frequency: 'monthly',
        templateItems: [{ name: 'Renta', price: 500, quantity: 1, tags: ['tag-1'] }],
        nextExecutionDate: '2026-08-01',
        updatedAt: '2026-07-01T00:00:00.000Z',
      })

      expect(payload).toEqual({
        id: 'rule-abc',
        movement_template: {
          type: 'expense',
          description: 'Renta',
          total_amount: 500,
          items: [{ name: 'Renta', price: 500, quantity: 1, tags: ['tag-1'] }],
        },
        frequency: 'monthly',
        execution_type: 'auto',
        next_execution_date: '2026-08-01',
        updated_at: '2026-07-01T00:00:00.000Z',
      })
    })
  })
})

describe('ManualEntryPage — onSubmit recurringRuleId (bug fix: no coaccionar undefined a null)', () => {
  let updateMovementMock: jest.Mock

  beforeEach(() => {
    jest.clearAllMocks()
    useTagsMock.mockReturnValue({ data: [], isLoading: false })
    useUserMock.mockReturnValue({ data: testUser })
    updateMovementMock = jest.fn()
    useMutateMovementMock.mockReturnValue({
      createMovement: jest.fn(),
      updateMovement: updateMovementMock,
      isCreating: false,
      isUpdating: false,
    })
  })

  // Igual al item sintético de `recurringMovement`, pero con un tag para que
  // `tagIds` (min 1) quede satisfecho vía `initialTagIds` sin tener que
  // interactuar con el selector de categorías.
  const taggedItem = {
    id: 'item-1',
    name: 'Renta',
    price: 500,
    quantity: 1,
    tags: [{ id: 'tag-1', name: 'Hogar', icon: 'Home' }],
  }

  const matchingStoredRule = {
    id: 'rule-1',
    executionType: 'auto',
    frequency: 'monthly',
    nextExecutionDate: '2026-07-01',
    deletedAt: null,
    movementTemplate: {
      type: 'expense',
      description: 'Renta',
      total_amount: 500,
      items: [],
    },
  }

  async function submitEditForm(movement: Movement) {
    renderEditPage(movement)

    const trigger = screen.getByLabelText('Frecuencia de recurrencia')
    await waitFor(() => {
      expect(trigger).not.toHaveTextContent('Selecciona frecuencia')
    })

    fireEvent.click(screen.getByRole('button', { name: /guardar cambios/i }))

    await waitFor(() => {
      expect(updateMovementMock).toHaveBeenCalledTimes(1)
    })

    return updateMovementMock.mock.calls[0][0] as { id: string; data: MovementFormData }
  }

  it('preserva recurringRuleId como undefined (no lo coacciona a null) cuando el movimiento cacheado nunca cargó la FK', async () => {
    recurringStoreGetItemMock.mockResolvedValue([matchingStoredRule])

    const movementWithoutFk: Movement = {
      ...recurringMovement,
      recurringRuleId: undefined,
      items: [taggedItem],
    }

    const { data } = await submitEditForm(movementWithoutFk)

    // Antes del fix, `existingMovement.recurringRuleId ?? null` mandaba
    // `null` acá — el guard de useMutateMovement.updateMutation
    // (`data.recurringRuleId !== undefined`) quedaba muerto y el backend
    // borraba una FK que en realidad ya existía server-side.
    expect(data.recurringRuleId).toBeUndefined()
  })

  it('reenvía el recurringRuleId existente sin tocarlo cuando el movimiento sigue siendo recurrente', async () => {
    recurringStoreGetItemMock.mockResolvedValue([matchingStoredRule])

    const movementWithFk: Movement = {
      ...recurringMovement,
      items: [taggedItem],
    }

    const { data } = await submitEditForm(movementWithFk)

    expect(data.recurringRuleId).toBe('rule-1')
  })

  it('manda recurringRuleId: null cuando el usuario destilda "¿Es recurrente?" en un movimiento que antes lo era', async () => {
    recurringStoreGetItemMock.mockResolvedValue([matchingStoredRule])

    const movementWithFk: Movement = {
      ...recurringMovement,
      items: [taggedItem],
    }

    renderEditPage(movementWithFk)

    const trigger = screen.getByLabelText('Frecuencia de recurrencia')
    await waitFor(() => {
      expect(trigger).not.toHaveTextContent('Selecciona frecuencia')
    })

    fireEvent.click(screen.getByRole('switch'))
    fireEvent.click(screen.getByRole('button', { name: /guardar cambios/i }))

    await waitFor(() => {
      expect(updateMovementMock).toHaveBeenCalledTimes(1)
    })

    const { data } = updateMovementMock.mock.calls[0][0] as { id: string; data: MovementFormData }
    expect(data.isRecurring).toBe(false)
    expect(data.recurringRuleId).toBeNull()
  })
})
