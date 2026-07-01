import { jest } from '@jest/globals'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import type { Tag } from '@/types/tag.types'
import type { UserProfile } from '@/types/user.types'

/**
 * T9.9: `ConfirmPage` entraba en "Maximum update depth exceeded" cuando
 * `receiptData` estaba presente, porque `const { data: tags = [] } = useTags()`
 * creaba un array nuevo en cada render mientras `data` seguía `undefined`
 * (ventana de carga inicial), lo que hacía pensar al `useEffect([receiptData,
 * tags])` que `tags` había cambiado en cada ciclo. El fix reemplaza el `[]`
 * inline por una constante module-level estable (`EMPTY_TAGS`).
 *
 * Estos tests mockean `useTags` devolviendo `data: undefined` (query aún sin
 * resolver) para reproducir exactamente la ventana donde el bug ocurría, y
 * verifican que no se dispara el warning de React ni se cuelga el render.
 * También cubren que edición de ítems, recálculo de totales y guardado
 * siguen funcionando (no debían romperse por el fix).
 */

const useTagsMock = jest.fn()
const useUserMock = jest.fn()
const useMutateMovementMock = jest.fn()

jest.unstable_mockModule('@/hooks/useTags', () => ({
  useTags: useTagsMock,
}))
jest.unstable_mockModule('@/hooks/useUser', () => ({
  useUser: useUserMock,
}))
jest.unstable_mockModule('@/hooks/useMutateMovement', () => ({
  useMutateMovement: useMutateMovementMock,
}))

const { default: ConfirmPage } = await import('./ConfirmPage')

const testUser: UserProfile = {
  id: 'u1',
  email: 'user@example.com',
  currency: 'USD',
  globalBudget: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
}

const sampleTags: Tag[] = [
  { id: 'tag-food', name: 'food', icon: 'Utensils', isCustom: false, categoryBudget: null, updatedAt: '2026-01-01T00:00:00.000Z' },
]

const receiptData = {
  total_amount: 15,
  description: 'Ticket supermercado',
  date: '2026-07-01T00:00:00.000Z',
  items: [
    { name: 'Pan', price: 5, quantity: 1, suggested_tags: ['food'] },
    { name: 'Leche', price: 10, quantity: 1, suggested_tags: [] },
  ],
}

// El total del header ("Total calculado") puede coincidir textualmente con
// el subtotal de un ítem individual (ambos formateados como "$X.XX"), así
// que se lee específicamente el párrafo asociado a esa etiqueta en vez de
// usar `getByText` sobre el monto (que rompería con matches múltiples).
function getCalculatedTotalText(): string | null {
  const label = screen.getByText('Total calculado')
  return label.nextElementSibling?.textContent ?? null
}

function renderConfirmPage() {
  const createMovementMock = jest.fn().mockResolvedValue(undefined)
  useMutateMovementMock.mockReturnValue({
    createMovement: createMovementMock,
    isCreating: false,
  })

  const utils = render(
    <MemoryRouter initialEntries={[{ pathname: '/add/confirm', state: { receiptData } }]}>
      <Routes>
        <Route path="/add/confirm" element={<ConfirmPage />} />
        <Route path="/add" element={<div>Add mock</div>} />
        <Route path="/" element={<div>Dashboard mock</div>} />
      </Routes>
    </MemoryRouter>,
  )
  return { ...utils, createMovementMock }
}

describe('ConfirmPage — T9.9 estabilidad del efecto de inicialización', () => {
  let consoleErrorSpy: jest.SpiedFunction<typeof console.error>

  beforeEach(() => {
    jest.clearAllMocks()
    useUserMock.mockReturnValue({ data: testUser })
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    consoleErrorSpy.mockRestore()
  })

  it('no entra en loop de render cuando useTags() aún no resolvió (data: undefined)', () => {
    // Reproduce exactamente la ventana de carga donde ocurría T9.9: `data`
    // sigue undefined, así que el componente cae al fallback de tags.
    useTagsMock.mockReturnValue({ data: undefined })

    renderConfirmPage()

    const loopErrors = consoleErrorSpy.mock.calls.filter((call) =>
      String(call[0]).includes('Maximum update depth exceeded'),
    )
    expect(loopErrors).toHaveLength(0)
  })

  it('inicializa los ítems editables a partir de receiptData sin loop', () => {
    useTagsMock.mockReturnValue({ data: undefined })

    renderConfirmPage()

    expect(screen.getByDisplayValue('Pan')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Leche')).toBeInTheDocument()
  })

  it('permite editar el precio de un ítem y recalcula el total mostrado', () => {
    useTagsMock.mockReturnValue({ data: sampleTags })

    renderConfirmPage()

    const priceInput = screen.getByLabelText('Precio ítem 1') as HTMLInputElement
    fireEvent.change(priceInput, { target: { value: '20' } })

    // Total recalculado: 20 (Pan editado) + 10 (Leche) = 30
    expect(getCalculatedTotalText()).toBe('$30.00')
  })

  it('permite aumentar y disminuir la cantidad de un ítem, recalculando el total', () => {
    useTagsMock.mockReturnValue({ data: sampleTags })

    renderConfirmPage()

    const increaseButtons = screen.getAllByLabelText('Aumentar cantidad')
    fireEvent.click(increaseButtons[0])
    // Pan: precio 5 x cantidad 2 = 10; total = 10 + 10 (Leche) = 20
    expect(getCalculatedTotalText()).toBe('$20.00')

    const decreaseButtons = screen.getAllByLabelText('Disminuir cantidad')
    fireEvent.click(decreaseButtons[0])
    // Vuelve a cantidad 1: total = 5 + 10 = 15
    expect(getCalculatedTotalText()).toBe('$15.00')
  })

  it('no permite bajar la cantidad de un ítem por debajo de 1', () => {
    useTagsMock.mockReturnValue({ data: sampleTags })

    renderConfirmPage()

    const decreaseButtons = screen.getAllByLabelText('Disminuir cantidad')
    fireEvent.click(decreaseButtons[0])
    fireEvent.click(decreaseButtons[0])

    // Sigue en cantidad 1 (clamped), el total no cambia por debajo del piso.
    expect(getCalculatedTotalText()).toBe('$15.00')
  })

  it('permite eliminar un ítem, recalculando el total y ocultando su input', () => {
    useTagsMock.mockReturnValue({ data: sampleTags })

    renderConfirmPage()

    fireEvent.click(screen.getByLabelText('Eliminar ítem 2'))

    expect(screen.queryByDisplayValue('Leche')).not.toBeInTheDocument()
    // Solo queda Pan: total = 5
    expect(getCalculatedTotalText()).toBe('$5.00')
  })

  it('permite alternar la selección de tags de un ítem y habilita/deshabilita Guardar', () => {
    useTagsMock.mockReturnValue({ data: sampleTags })

    renderConfirmPage()

    const saveButton = screen.getByRole('button', { name: 'Confirmar y Guardar' })
    // Leche (segundo ítem) no trae suggested_tags: su badge arranca sin seleccionar.
    const tagButtons = screen.getAllByRole('button', { name: 'Comida' })

    // Desmarcar el tag de Pan (único tag seleccionado en todo el formulario)
    // deja a Guardar deshabilitado.
    fireEvent.click(tagButtons[0])
    expect(saveButton).toBeDisabled()

    // Volver a marcarlo lo habilita de nuevo.
    fireEvent.click(tagButtons[0])
    expect(saveButton).not.toBeDisabled()
  })

  it('el botón Cancelar navega de vuelta a /add sin guardar', async () => {
    useTagsMock.mockReturnValue({ data: sampleTags })

    const { createMovementMock } = renderConfirmPage()

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(createMovementMock).not.toHaveBeenCalled()
  })

  it('guarda el movimiento con el total calculado y navega al Dashboard', async () => {
    useTagsMock.mockReturnValue({ data: sampleTags })

    const { createMovementMock } = renderConfirmPage()

    // El primer ítem ("Pan") ya viene con el tag "food" preseleccionado por
    // `suggested_tags`, así que el botón de guardar queda habilitado.
    const saveButton = screen.getByRole('button', { name: 'Confirmar y Guardar' })
    expect(saveButton).not.toBeDisabled()

    fireEvent.click(saveButton)

    await waitFor(() => expect(createMovementMock).toHaveBeenCalledTimes(1))
    expect(createMovementMock).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'expense',
        totalAmount: 15,
        description: 'Ticket supermercado',
        tagIds: ['tag-food'],
      }),
    )

    await screen.findByText('Dashboard mock')
  })
})
