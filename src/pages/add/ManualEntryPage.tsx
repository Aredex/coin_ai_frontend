import { useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { useForm, useFieldArray } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ChevronLeft, Plus, Trash2, ChevronDown, ChevronUp } from 'lucide-react'
import { v4 as uuidv4 } from 'uuid'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import TagBadge from '@/components/shared/TagBadge'
import LoadingSpinner from '@/components/shared/LoadingSpinner'
import { useTags } from '@/hooks/useTags'
import { useUser } from '@/hooks/useUser'
import { useMutateMovement } from '@/hooks/useMutateMovement'
import { movementSchema } from '@/schemas/movement.schema'
import { recurringStore } from '@/lib/storage'
import type { MovementFormData } from '@/schemas/movement.schema'
import type { Movement } from '@/types/movement.types'

const RECURRING_RULES_KEY = 'rules'

// Matches the format read by RecurringPage and buildRecurringMovements
interface StoredRecurringRule {
  id: string
  executionType: 'auto' | 'manual'
  frequency: string
  nextExecutionDate: string
  deletedAt: string | null
  movementTemplate: {
    type: 'income' | 'expense'
    description: string
    total_amount: number
    items: Array<{
      name: string
      price: number
      quantity: number
      tags: string[]
    }>
  }
}

function calculateNextDate(frequency: 'daily' | 'weekly' | 'monthly'): string {
  const next = new Date()
  if (frequency === 'daily') next.setDate(next.getDate() + 1)
  else if (frequency === 'weekly') next.setDate(next.getDate() + 7)
  else next.setMonth(next.getMonth() + 1)
  return next.toISOString().slice(0, 10)
}

// Extend schema to include items
const manualSchema = movementSchema.extend({
  items: z
    .array(
      z.object({
        name: z.string().min(1, 'El nombre es requerido'),
        price: z.number().positive('El precio debe ser mayor a 0'),
        quantity: z.number().int().min(1, 'La cantidad mínima es 1'),
      }),
    )
    .optional(),
})

type ManualFormData = z.infer<typeof manualSchema>

interface LocationState {
  type?: 'income' | 'expense'
  movement?: Movement
}

function todayDateString(): string {
  const now = new Date()
  const yyyy = now.getFullYear()
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const dd = String(now.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

export default function ManualEntryPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const state = location.state as LocationState | null

  const existingMovement = state?.movement
  const initialType = state?.type ?? existingMovement?.type ?? 'expense'

  const { data: tags = [], isLoading: isLoadingTags } = useTags()
  const { data: user } = useUser()
  const { createMovement, updateMovement, isCreating, isUpdating } = useMutateMovement()

  const currency = user?.currency ?? 'USD'
  const currencySymbol = new Intl.NumberFormat('en-US', { style: 'currency', currency })
    .formatToParts(0)
    .find((p) => p.type === 'currency')?.value ?? '$'

  const initialTagIds = existingMovement
    ? existingMovement.items.flatMap((i) => i.tags.map((t) => t.id))
    : []

  const [selectedTagIds, setSelectedTagIds] = useState<string[]>(
    Array.from(new Set(initialTagIds)),
  )
  const [showItems, setShowItems] = useState(false)

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    control,
    formState: { errors },
  } = useForm<ManualFormData>({
    resolver: zodResolver(manualSchema),
    defaultValues: {
      type: initialType,
      totalAmount: existingMovement?.totalAmount ?? ('' as unknown as number),
      description: existingMovement?.description ?? '',
      date: existingMovement
        ? existingMovement.date.slice(0, 10)
        : todayDateString(),
      tagIds: initialTagIds,
      isRecurring: existingMovement?.isRecurring ?? false,
      frequency: undefined,
      items: [],
    },
  })

  const { fields: itemFields, append: appendItem, remove: removeItem } = useFieldArray({
    control,
    name: 'items',
  })

  const movementType = watch('type')
  const isRecurring = watch('isRecurring')
  const isSaving = isCreating || isUpdating

  const toggleTag = (tagId: string) => {
    const next = selectedTagIds.includes(tagId)
      ? selectedTagIds.filter((id) => id !== tagId)
      : [...selectedTagIds, tagId]
    setSelectedTagIds(next)
    setValue('tagIds', next, { shouldValidate: true })
  }

  const onSubmit = async (data: ManualFormData) => {
    const formData: MovementFormData = {
      ...data,
      tagIds: selectedTagIds,
    }

    if (existingMovement) {
      await updateMovement({ id: existingMovement.id, data: formData })
    } else {
      await createMovement(formData)

      // Persist recurring rule so RecurringPage and lazy-sync can generate future occurrences
      if (data.isRecurring && data.frequency) {
        const rawItems = data.items ?? []
        const templateItems =
          rawItems.length > 0
            ? rawItems.map((item) => ({
                name: item.name,
                price: item.price,
                quantity: item.quantity,
                tags: selectedTagIds,
              }))
            : [
                {
                  name: data.description,
                  price: data.totalAmount,
                  quantity: 1,
                  tags: selectedTagIds,
                },
              ]

        const rule: StoredRecurringRule = {
          id: uuidv4(),
          executionType: 'auto',
          frequency: data.frequency,
          nextExecutionDate: calculateNextDate(data.frequency),
          deletedAt: null,
          movementTemplate: {
            type: data.type,
            description: data.description,
            total_amount: data.totalAmount,
            items: templateItems,
          },
        }

        const existingRules =
          (await recurringStore.getItem<StoredRecurringRule[]>(RECURRING_RULES_KEY)) ?? []
        await recurringStore.setItem(RECURRING_RULES_KEY, [...existingRules, rule])
      }
    }

    void navigate('/')
  }

  if (isLoadingTags) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <LoadingSpinner />
      </div>
    )
  }

  return (
    <div className="flex flex-col min-h-full">
      {/* Header */}
      <div className="flex items-center gap-3 px-4 pt-4 pb-2">
        <button
          type="button"
          onClick={() => void navigate(-1)}
          className="p-2 -ml-2 rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          aria-label="Volver"
        >
          <ChevronLeft size={20} />
        </button>
        <h1 className="text-lg font-semibold text-white">
          {existingMovement ? 'Editar movimiento' : 'Nuevo movimiento'}
        </h1>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5 px-4 pb-8">
        {/* Toggle Gasto / Ingreso */}
        <div className="flex rounded-lg bg-slate-800 p-1 gap-1" role="group" aria-label="Tipo de movimiento">
          <button
            type="button"
            onClick={() => setValue('type', 'expense')}
            className={`flex-1 py-2 rounded-md text-sm font-medium transition-all ${
              movementType === 'expense'
                ? 'bg-red-500 text-white shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
            aria-pressed={movementType === 'expense'}
          >
            Gasto
          </button>
          <button
            type="button"
            onClick={() => setValue('type', 'income')}
            className={`flex-1 py-2 rounded-md text-sm font-medium transition-all ${
              movementType === 'income'
                ? 'bg-emerald-500 text-white shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
            aria-pressed={movementType === 'income'}
          >
            Ingreso
          </button>
        </div>

        {/* Monto */}
        <div>
          <div className="relative">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-bold text-slate-400">
              {currencySymbol}
            </span>
            <Input
              type="number"
              step="0.01"
              min="0"
              placeholder="0.00"
              aria-label="Monto"
              aria-invalid={errors.totalAmount ? 'true' : 'false'}
              className="pl-10 text-2xl font-bold h-14 bg-slate-800 border-slate-700 text-white placeholder:text-slate-600"
              {...register('totalAmount', { valueAsNumber: true })}
            />
          </div>
          {errors.totalAmount && (
            <p role="alert" className="mt-1 text-sm text-red-400">{errors.totalAmount.message}</p>
          )}
        </div>

        {/* Descripción */}
        <div>
          <Input
            type="text"
            placeholder="Descripción (opcional)"
            aria-label="Descripción"
            className="bg-slate-800 border-slate-700 text-white placeholder:text-slate-500"
            {...register('description')}
          />
          {errors.description && (
            <p role="alert" className="mt-1 text-sm text-red-400">{errors.description.message}</p>
          )}
        </div>

        {/* Fecha */}
        <div>
          <Input
            type="date"
            aria-label="Fecha"
            aria-invalid={errors.date ? 'true' : 'false'}
            className="bg-slate-800 border-slate-700 text-white"
            {...register('date')}
          />
          {errors.date && (
            <p role="alert" className="mt-1 text-sm text-red-400">{errors.date.message}</p>
          )}
        </div>

        {/* Selector de tags */}
        <div>
          <p className="text-sm font-medium text-slate-300 mb-2">Categorías</p>
          <div className="flex flex-wrap gap-2">
            {tags.map((tag) => (
              <TagBadge
                key={tag.id}
                tag={tag}
                selected={selectedTagIds.includes(tag.id)}
                size="md"
                onClick={() => toggleTag(tag.id)}
              />
            ))}
          </div>
          {errors.tagIds && (
            <p role="alert" className="mt-1.5 text-sm text-red-400">{errors.tagIds.message}</p>
          )}
        </div>

        {/* Toggle recurrente */}
        <div className="flex items-center justify-between py-2 border-t border-slate-800">
          <span className="text-sm font-medium text-slate-300">¿Es recurrente?</span>
          <button
            type="button"
            role="switch"
            aria-checked={isRecurring}
            onClick={() => setValue('isRecurring', !isRecurring)}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
              isRecurring ? 'bg-emerald-500' : 'bg-slate-700'
            }`}
          >
            <span
              className={`inline-block size-4 rounded-full bg-white shadow transition-transform ${
                isRecurring ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {isRecurring && (
          <div>
            <Select
              onValueChange={(val) =>
                setValue('frequency', val as 'daily' | 'weekly' | 'monthly', { shouldValidate: true })
              }
            >
              <SelectTrigger
                className="bg-slate-800 border-slate-700 text-white"
                aria-label="Frecuencia de recurrencia"
              >
                <SelectValue placeholder="Selecciona frecuencia" />
              </SelectTrigger>
              <SelectContent className="bg-slate-800 border-slate-700 text-white">
                <SelectItem value="daily">Diario</SelectItem>
                <SelectItem value="weekly">Semanal</SelectItem>
                <SelectItem value="monthly">Mensual</SelectItem>
              </SelectContent>
            </Select>
            {errors.frequency && (
              <p role="alert" className="mt-1 text-sm text-red-400">{errors.frequency.message}</p>
            )}
          </div>
        )}

        {/* Sección ítems */}
        <div className="border-t border-slate-800 pt-2">
          <button
            type="button"
            className="flex items-center justify-between w-full py-2 text-sm font-medium text-slate-300 hover:text-white transition-colors"
            onClick={() => setShowItems((v) => !v)}
            aria-expanded={showItems}
          >
            <span>Ítems detallados (opcional)</span>
            {showItems ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>

          {showItems && (
            <div className="flex flex-col gap-3 mt-2">
              {itemFields.map((field, index) => (
                <div key={field.id} className="flex gap-2 items-start bg-slate-800 p-3 rounded-lg">
                  <div className="flex-1 flex flex-col gap-2">
                    <Input
                      placeholder="Nombre del ítem"
                      aria-label={`Nombre ítem ${index + 1}`}
                      className="bg-slate-700 border-slate-600 text-white placeholder:text-slate-500 h-8 text-sm"
                      {...register(`items.${index}.name`)}
                    />
                    <div className="flex gap-2">
                      <Input
                        type="number"
                        step="0.01"
                        placeholder="Precio"
                        aria-label={`Precio ítem ${index + 1}`}
                        className="bg-slate-700 border-slate-600 text-white placeholder:text-slate-500 h-8 text-sm"
                        {...register(`items.${index}.price`, { valueAsNumber: true })}
                      />
                      <Input
                        type="number"
                        min="1"
                        placeholder="Cant."
                        aria-label={`Cantidad ítem ${index + 1}`}
                        className="w-20 bg-slate-700 border-slate-600 text-white placeholder:text-slate-500 h-8 text-sm"
                        {...register(`items.${index}.quantity`, { valueAsNumber: true })}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeItem(index)}
                    className="mt-1 p-1.5 text-slate-400 hover:text-red-400 transition-colors"
                    aria-label={`Eliminar ítem ${index + 1}`}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => appendItem({ name: '', price: 0, quantity: 1 })}
                className="flex items-center gap-2 text-sm text-slate-400 hover:text-white transition-colors py-1"
              >
                <Plus size={14} />
                Añadir ítem
              </button>
            </div>
          )}
        </div>

        {/* Botón guardar */}
        <Button
          type="submit"
          disabled={isSaving}
          className={`w-full h-12 text-base font-semibold ${
            movementType === 'income'
              ? 'bg-emerald-600 hover:bg-emerald-500'
              : 'bg-red-600 hover:bg-red-500'
          }`}
        >
          {isSaving ? (
            <span className="flex items-center gap-2">
              <LoadingSpinner size="sm" /> Guardando...
            </span>
          ) : existingMovement ? (
            'Guardar cambios'
          ) : movementType === 'income' ? (
            'Guardar ingreso'
          ) : (
            'Guardar gasto'
          )}
        </Button>
      </form>
    </div>
  )
}
