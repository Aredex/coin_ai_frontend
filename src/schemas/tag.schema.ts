import { z } from 'zod'

export const tagSchema = z.object({
  name: z
    .string()
    .min(1, 'El nombre es requerido')
    .max(50, 'El nombre no puede superar 50 caracteres'),
  icon: z.string().min(1, 'El icono es requerido'),
  categoryBudget: z.number().min(0, 'El presupuesto debe ser mayor o igual a 0'),
})

export type TagFormData = z.infer<typeof tagSchema>
