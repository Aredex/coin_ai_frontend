import { useState, useEffect } from 'react'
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
import CreateTagDialog from '@/components/shared/CreateTagDialog'
import { useTags } from '@/hooks/useTags'
import { useUser } from '@/hooks/useUser'
import { useMutateMovement } from '@/hooks/useMutateMovement'
import { movementSchema } from '@/schemas/movement.schema'
import { recurringStore } from '@/lib/storage'
import type { MovementFormData } from '@/schemas/movement.schema'
import type { Movement } from '@/types/movement.types'
import type { Tag } from '@/types/tag.types'
import type { RecurringRuleWirePayload } from '@/hooks/useMutateMovement'

const RECURRING_RULES_KEY = 'rules'

// Single source of truth for frequency options: feeds both the SelectItem
// list and the `items` prop passed to <Select>. Base UI's <SelectValue>
// only resolves the trigger label from `items` (a value/label record) —
// without it, the trigger falls back to the raw stored value ("weekly")
// instead of the translated label ("Semanal").
const FREQUENCY_OPTIONS: Array<{ value: 'daily' | 'weekly' | 'monthly'; label: string }> = [
  { value: 'daily', label: 'Diario' },
  { value: 'weekly', label: 'Semanal' },
  { value: 'monthly', label: 'Mensual' },
]

const FREQUENCY_LABELS: Record<'daily' | 'weekly' | 'monthly', string> = Object.fromEntries(
  FREQUENCY_OPTIONS.map(({ value, label }) => [value, label]),
) as Record<'daily' | 'weekly' | 'monthly', string>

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

type RecurringTemplateItem = { name: string; price: number; quantity: number; tags: string[] }

/**
 * Builds the `movement_template.items` shared by both the wire-format
 * RecurringRule payload (sent to the backend) and the local `StoredRecurringRule`
 * (persisted to `recurringStore`) — extracted so both call sites stay in sync
 * and the mapping is unit-testable without driving the full form UI.
 */
export function buildRecurringTemplateItems(
  data: Pick<ManualFormData, 'items' | 'description' | 'totalAmount'>,
  tagIds: string[],
): RecurringTemplateItem[] {
  const rawItems = data.items ?? []
  if (rawItems.length > 0) {
    return rawItems.map((item) => ({
      name: item.name,
      price: item.price,
      quantity: item.quantity,
      tags: tagIds,
    }))
  }
  return [
    {
      name: data.description,
      price: data.totalAmount,
      quantity: 1,
      tags: tagIds,
    },
  ]
}

/**
 * Builds the wire-format (snake_case) RecurringRule payload — shape of the
 * backend's `RecurringRuleSyncDto` — for a newly created recurring movement.
 *
 * Bug fix: this used to have no equivalent at all — the rule was only ever
 * written to local `recurringStore`, never sent to `/api/sync`. Passed to
 * `createMovement` so it's encoladas/enviada en el mismo batch que el
 * movimiento (ver `useMutateMovement.createMovement`).
 */
export function buildRecurringRuleWirePayload(params: {
  id: string
  type: 'income' | 'expense'
  description: string
  totalAmount: number
  frequency: 'daily' | 'weekly' | 'monthly'
  templateItems: RecurringTemplateItem[]
  nextExecutionDate: string
  updatedAt: string
}): RecurringRuleWirePayload {
  return {
    id: params.id,
    movement_template: {
      type: params.type,
      description: params.description,
      total_amount: params.totalAmount,
      items: params.templateItems,
    },
    frequency: params.frequency,
    execution_type: 'auto',
    next_execution_date: params.nextExecutionDate,
    updated_at: params.updatedAt,
  }
}

// Extend schema to include items
const manualSchema = movementSchema.safeExtend({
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

/**
 * A movement's single item is indistinguishable from the synthetic
 * placeholder created by buildItemsPayload() for "gasto rápido" entries
 * (no user-authored item detail — the item only exists so ItemTag has an
 * item_id to attach tags to). Loading it back into the items form section
 * would let the user edit description/totalAmount without the mirrored
 * item staying in sync, and would falsely mark the movement as "having
 * items". Detect that case so it's excluded from defaultValues.items and
 * a fresh synthetic item is regenerated on save instead (HIST-11 / D5).
 */
function isSyntheticPlaceholderItem(movement: Movement): boolean {
  if (movement.items.length !== 1) return false
  const [item] = movement.items
  return (
    item.name === movement.description &&
    item.price === movement.totalAmount &&
    item.quantity === 1
  )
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

  const hasRealItems = existingMovement
    ? !isSyntheticPlaceholderItem(existingMovement)
    : false

  const initialItems =
    existingMovement && hasRealItems
      ? existingMovement.items.map((item) => ({
          name: item.name,
          price: item.price,
          quantity: item.quantity,
        }))
      : []

  const [selectedTagIds, setSelectedTagIds] = useState<string[]>(
    Array.from(new Set(initialTagIds)),
  )
  const [showItems, setShowItems] = useState(hasRealItems)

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
      items: initialItems,
    },
  })

  const { fields: itemFields, append: appendItem, remove: removeItem } = useFieldArray({
    control,
    name: 'items',
  })

  const movementType = watch('type')
  const isRecurring = watch('isRecurring')
  const isSaving = isCreating || isUpdating

  // Preload recurring frequency when editing (HIST-11 relacionado). T9.10:
  // el lookup preferido es directo por la FK `recurringRuleId` del
  // movimiento en vez de un match best-effort por type + description +
  // total_amount — así editar la descripción (o el monto) de un movimiento
  // recurrente ya no rompe el match y vacía el selector de frecuencia al
  // reabrir "Editar".
  //
  // Bug fix: movimientos recurrentes creados ANTES de que existiera el
  // campo `recurringRuleId` (o cacheados por el cron sin esa FK) no tienen
  // forma de matchear por id — sin fallback, el selector de frecuencia
  // quedaba vacío para todo dato legacy. Se reintroduce el match viejo por
  // type + description + total_amount, pero solo como último recurso
  // cuando no hay `recurringRuleId` (nunca reemplaza al match por id, que
  // sigue siendo preferido y más preciso).
  useEffect(() => {
    if (!existingMovement?.isRecurring) return

    let cancelled = false
    void (async () => {
      const storedRules =
        (await recurringStore.getItem<StoredRecurringRule[]>(RECURRING_RULES_KEY)) ?? []
      const activeRules = storedRules.filter((rule) => rule.deletedAt === null)

      const match = existingMovement.recurringRuleId
        ? activeRules.find((rule) => rule.id === existingMovement.recurringRuleId)
        : activeRules.find(
            (rule) =>
              rule.movementTemplate.type === existingMovement.type &&
              rule.movementTemplate.description === existingMovement.description &&
              rule.movementTemplate.total_amount === existingMovement.totalAmount,
          )

      if (match && !cancelled) {
        setValue('frequency', match.frequency as 'daily' | 'weekly' | 'monthly', {
          shouldValidate: true,
        })
      }
    })()

    return () => {
      cancelled = true
    }
    // existingMovement es estable por render (viene de location.state)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existingMovement?.id])

  const toggleTag = (tagId: string) => {
    const next = selectedTagIds.includes(tagId)
      ? selectedTagIds.filter((id) => id !== tagId)
      : [...selectedTagIds, tagId]
    setSelectedTagIds(next)
    setValue('tagIds', next, { shouldValidate: true })
  }

  const handleTagCreated = (tag: Tag) => {
    const next = [...selectedTagIds, tag.id]
    setSelectedTagIds(next)
    setValue('tagIds', next, { shouldValidate: true })
  }

  const onSubmit = async (data: ManualFormData) => {
    // T9.10: al crear un movimiento recurrente nuevo se genera el
    // `recurringRuleId` acá mismo, para que el mismo id sea tanto la FK del
    // movimiento como el id de la regla persistida en recurringStore más
    // abajo — así el lookup de precarga (efecto de arriba) puede matchear
    // por id en vez de por description/total_amount.
    const isNewRecurring = !existingMovement && data.isRecurring && Boolean(data.frequency)
    const newRecurringRuleId = isNewRecurring ? uuidv4() : null
    // Bug fix: no coaccionar `existingMovement.recurringRuleId` a `null` acá.
    // Si viene `undefined` (movimiento cacheado sin la FK, ej. generado por
    // el cron) hay que preservarlo como `undefined` para que el guard de
    // useMutateMovement.updateMutation (`data.recurringRuleId !== undefined`)
    // omita la key del payload y el backend no borre la FK real. Solo se
    // manda `null` explícito cuando el usuario realmente destildó "Es
    // recurrente" en un movimiento que antes lo era.
    const isUnsettingRecurring = Boolean(existingMovement?.isRecurring) && !data.isRecurring
    const recurringRuleId = existingMovement
      ? isUnsettingRecurring
        ? null
        : existingMovement.recurringRuleId
      : newRecurringRuleId

    const formData: MovementFormData = {
      ...data,
      tagIds: selectedTagIds,
      recurringRuleId,
    }

    if (existingMovement) {
      await updateMovement({ id: existingMovement.id, data: formData })
    } else if (isNewRecurring && data.frequency && newRecurringRuleId) {
      const templateItems = buildRecurringTemplateItems(data, selectedTagIds)
      const nextExecutionDate = calculateNextDate(data.frequency)
      const nowIso = new Date().toISOString()

      // Bug fix: la RecurringRule antes solo se guardaba en `recurringStore`
      // (IndexedDB local) — nunca se encolaba/enviaba hacia el backend, así
      // que el cron server-side jamás llegaba a materializar las próximas
      // ocurrencias en otro dispositivo (o tras reinstalar). Ahora se pasa
      // el wire payload (snake_case, shape de RecurringRuleSyncDto) a
      // `createMovement`, que la encola/envía en el mismo batch de sync que
      // el movimiento (ver useMutateMovement.createMovement).
      const recurringRuleWire = buildRecurringRuleWirePayload({
        id: newRecurringRuleId,
        type: data.type,
        description: data.description,
        totalAmount: data.totalAmount,
        frequency: data.frequency,
        templateItems,
        nextExecutionDate,
        updatedAt: nowIso,
      })

      await createMovement(formData, recurringRuleWire)

      // Se conserva la escritura local: RecurringPage lista las reglas desde
      // `recurringStore`, y el preload de frecuencia (efecto de arriba) y el
      // lazy-sync también leen de ahí — el envío al backend (arriba) no
      // reemplaza esta copia local, la complementa.
      const rule: StoredRecurringRule = {
        id: newRecurringRuleId,
        executionType: 'auto',
        frequency: data.frequency,
        nextExecutionDate,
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
    } else {
      await createMovement(formData)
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
            placeholder="Descripción"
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
            <CreateTagDialog onCreated={handleTagCreated} />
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
              items={FREQUENCY_LABELS}
              // Base UI's Select decides controlled-vs-uncontrolled on its
              // *first* render based on whether `value` is `undefined`
              // (see useControlled: `isControlled = value !== undefined`,
              // fixed for the component's lifetime via a ref). When editing
              // a recurring movement, `watch('frequency')` starts as
              // `undefined` and the async preload effect only calls
              // `setValue('frequency', ...)` after mount — by then the
              // Select has already locked itself as uncontrolled and
              // silently ignores the new value. Falling back to `null`
              // (a defined, non-undefined value) keeps it controlled from
              // the very first render, so the later programmatic update
              // is applied instead of dropped (QA regression, Fase 7 reopen).
              value={watch('frequency') ?? null}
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
                {FREQUENCY_OPTIONS.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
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
                      aria-invalid={errors.items?.[index]?.name ? 'true' : 'false'}
                      className="bg-slate-700 border-slate-600 text-white placeholder:text-slate-500 h-8 text-sm"
                      {...register(`items.${index}.name`)}
                    />
                    {errors.items?.[index]?.name && (
                      <p role="alert" className="text-xs text-red-400">
                        {errors.items[index]?.name?.message}
                      </p>
                    )}
                    <div className="flex gap-2">
                      <div className="flex-1">
                        <Input
                          type="number"
                          step="0.01"
                          placeholder="Precio"
                          aria-label={`Precio ítem ${index + 1}`}
                          aria-invalid={errors.items?.[index]?.price ? 'true' : 'false'}
                          className="bg-slate-700 border-slate-600 text-white placeholder:text-slate-500 h-8 text-sm"
                          {...register(`items.${index}.price`, { valueAsNumber: true })}
                        />
                        {errors.items?.[index]?.price && (
                          <p role="alert" className="mt-1 text-xs text-red-400">
                            {errors.items[index]?.price?.message}
                          </p>
                        )}
                      </div>
                      <div className="w-20">
                        <Input
                          type="number"
                          min="1"
                          placeholder="Cant."
                          aria-label={`Cantidad ítem ${index + 1}`}
                          aria-invalid={errors.items?.[index]?.quantity ? 'true' : 'false'}
                          className="w-20 bg-slate-700 border-slate-600 text-white placeholder:text-slate-500 h-8 text-sm"
                          {...register(`items.${index}.quantity`, { valueAsNumber: true })}
                        />
                        {errors.items?.[index]?.quantity && (
                          <p role="alert" className="mt-1 text-xs text-red-400">
                            {errors.items[index]?.quantity?.message}
                          </p>
                        )}
                      </div>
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
