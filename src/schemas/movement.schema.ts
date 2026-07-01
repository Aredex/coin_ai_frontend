import { z } from 'zod'

export const movementSchema = z
  .object({
    type: z.enum(['income', 'expense']),
    totalAmount: z
      .number({ error: 'El monto debe ser mayor a 0' })
      .positive('El monto debe ser mayor a 0'),
    description: z.string().min(1, 'La descripción es requerida'),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato de fecha inválido (YYYY-MM-DD)'),
    tagIds: z.array(z.string()).min(1, 'Selecciona al menos un tag'),
    isRecurring: z.boolean(),
    frequency: z.enum(['daily', 'weekly', 'monthly']).optional(),
    // FK to the RecurringRule that owns this movement (T9.10). Not user-editable
    // via the form UI — ManualEntryPage computes/carries it at submit time.
    recurringRuleId: z.string().nullable().optional(),
    items: z
      .array(
        z.object({
          name: z.string().min(1),
          price: z.number().positive(),
          quantity: z.number().int().min(1),
        }),
      )
      .optional(),
  })
  .refine((data) => !data.isRecurring || data.frequency !== undefined, {
    message: 'La frecuencia es requerida para movimientos recurrentes',
    path: ['frequency'],
  })

export type MovementFormData = z.infer<typeof movementSchema>
