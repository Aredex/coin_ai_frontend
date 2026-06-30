import { z } from 'zod'

export const userSchema = z.object({
  currency: z
    .string()
    .min(3, 'La moneda debe tener 3 caracteres')
    .max(3, 'La moneda debe tener 3 caracteres'),
  globalBudget: z.number().min(0, 'El presupuesto debe ser mayor o igual a 0'),
})

export type UserFormData = z.infer<typeof userSchema>
