import { movementSchema } from './movement.schema'

const baseData = {
  type: 'expense' as const,
  description: 'Café',
  date: '2026-07-01',
  tagIds: ['tag-1'],
  isRecurring: false,
  frequency: undefined,
}

describe('movementSchema — totalAmount (MAN-02)', () => {
  it('shows the custom message when totalAmount is NaN (empty input via valueAsNumber)', () => {
    // react-hook-form's `valueAsNumber` reads `input.valueAsNumber`, que es NaN
    // cuando el campo está vacío — este es el input real que dispara el bug.
    const result = movementSchema.safeParse({ ...baseData, totalAmount: NaN })

    expect(result.success).toBe(false)
    if (!result.success) {
      const amountIssue = result.error.issues.find((issue) => issue.path[0] === 'totalAmount')
      expect(amountIssue?.message).toBe('El monto debe ser mayor a 0')
    }
  })

  it('shows the custom message when totalAmount is 0 or negative', () => {
    const result = movementSchema.safeParse({ ...baseData, totalAmount: -5 })

    expect(result.success).toBe(false)
    if (!result.success) {
      const amountIssue = result.error.issues.find((issue) => issue.path[0] === 'totalAmount')
      expect(amountIssue?.message).toBe('El monto debe ser mayor a 0')
    }
  })

  it('accepts a positive totalAmount', () => {
    const result = movementSchema.safeParse({ ...baseData, totalAmount: 42.5 })
    expect(result.success).toBe(true)
  })
})

describe('movementSchema — description (D7: obligatoria)', () => {
  it('rejects an empty description', () => {
    const result = movementSchema.safeParse({ ...baseData, totalAmount: 10, description: '' })

    expect(result.success).toBe(false)
    if (!result.success) {
      const descriptionIssue = result.error.issues.find((issue) => issue.path[0] === 'description')
      expect(descriptionIssue?.message).toBe('La descripción es requerida')
    }
  })
})
