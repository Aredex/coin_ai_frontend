import { jest } from '@jest/globals'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import type { Tag } from '@/types/tag.types'

// `@/hooks/useMutateTags` transitivamente importa `@/lib/api`, que a su vez
// importa el cliente de Supabase (requiere `import.meta.env`, no disponible
// bajo Jest/ts-jest) — se mockea directamente el hook, igual que en
// ManualEntryPage.test.tsx.
const createTagMock = jest.fn()

jest.unstable_mockModule('@/hooks/useMutateTags', () => ({
  useMutateTags: () => ({
    createTag: createTagMock,
    isCreating: false,
  }),
}))

const { default: CreateTagDialog } = await import('./CreateTagDialog')

const createdTag: Tag = {
  id: 'tag-new',
  name: 'Mascotas',
  icon: 'Tag',
  isCustom: true,
  categoryBudget: 0,
  updatedAt: '2026-07-01T00:00:00.000Z',
}

/**
 * Renders <CreateTagDialog> nested inside a parent <form> with its own
 * onSubmit — mirrors how it's actually used in ManualEntryPage ("Nuevo
 * movimiento"), where CreateTagDialog is a child of that outer form.
 */
function renderInsideParentForm(parentOnSubmit: () => void) {
  return render(
    <form
      onSubmit={(e) => {
        e.preventDefault()
        parentOnSubmit()
      }}
    >
      <CreateTagDialog />
    </form>,
  )
}

describe('CreateTagDialog — aislamiento del form padre al guardar (bug fix T9.8 reopen)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    createTagMock.mockResolvedValue(createdTag)
  })

  it('NO dispara el onSubmit del formulario padre al crear una categoría exitosamente', async () => {
    const parentOnSubmit = jest.fn()
    renderInsideParentForm(parentOnSubmit)

    fireEvent.click(screen.getByLabelText('Crear categoría personalizada'))

    const nameInput = screen.getByLabelText('Nombre')
    fireEvent.change(nameInput, { target: { value: 'Mascotas' } })

    fireEvent.click(screen.getByRole('button', { name: /crear categoría/i }))

    await waitFor(() => {
      expect(createTagMock).toHaveBeenCalledTimes(1)
    })

    // El bug reportado: el submit del form interno del diálogo "burbujeaba"
    // hacia el form padre a través del árbol de React (los portales de
    // @base-ui/react propagan eventos según el árbol de React, no el DOM),
    // disparando erróneamente la validación de "Nuevo movimiento".
    expect(parentOnSubmit).not.toHaveBeenCalled()
  })

  it('el trigger para abrir el diálogo es type="button" y no dispara el submit del form padre', () => {
    const parentOnSubmit = jest.fn()
    renderInsideParentForm(parentOnSubmit)

    fireEvent.click(screen.getByLabelText('Crear categoría personalizada'))

    expect(parentOnSubmit).not.toHaveBeenCalled()
  })
})
