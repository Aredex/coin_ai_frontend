import { useState, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { ChevronLeft, Plus, Minus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import LoadingSpinner from '@/components/shared/LoadingSpinner'
import TagBadge from '@/components/shared/TagBadge'
import { useTags } from '@/hooks/useTags'
import { useUser } from '@/hooks/useUser'
import { useMutateMovement } from '@/hooks/useMutateMovement'
import type { Tag } from '@/types/tag.types'

// T9.9: referencia module-level estable. Un fallback `= []` inline crea un
// array nuevo en cada render mientras `data` está `undefined` (ventana de
// carga inicial de useTags()); al ser distinto por referencia en cada
// render, el useEffect que depende de `tags` se reejecuta indefinidamente
// ("Maximum update depth exceeded"). Esta constante nunca cambia de
// identidad, así que el efecto solo reacciona a cambios reales de `tags`.
const EMPTY_TAGS: Tag[] = []

interface ReceiptItem {
  name: string
  price: number
  quantity: number
  suggested_tags: string[]
}

interface ReceiptData {
  total_amount: number
  description: string
  date: string
  items: ReceiptItem[]
}

interface EditableItem {
  name: string
  price: number
  quantity: number
  selectedTagIds: string[]
}

function todayDateString(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export default function ConfirmPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const receiptData = (location.state as { receiptData?: ReceiptData } | null)?.receiptData

  const { data: tags = EMPTY_TAGS } = useTags()
  const { data: user } = useUser()
  const { createMovement, isCreating } = useMutateMovement()

  const currency = user?.currency ?? 'USD'

  const [description, setDescription] = useState(receiptData?.description ?? '')
  const [date, setDate] = useState(receiptData?.date?.slice(0, 10) ?? todayDateString())
  const [editableItems, setEditableItems] = useState<EditableItem[]>([])

  useEffect(() => {
    if (!receiptData) return

    const initial: EditableItem[] = receiptData.items.map((item) => {
      const matchedTagIds = item.suggested_tags
        .map((suggestedName) => tags.find((t) => t.name === suggestedName)?.id)
        .filter((id): id is string => id !== undefined)

      return {
        name: item.name,
        price: item.price,
        quantity: item.quantity,
        selectedTagIds: matchedTagIds,
      }
    })
    setEditableItems(initial)
  }, [receiptData, tags])

  useEffect(() => {
    if (!receiptData) {
      void navigate('/add')
    }
  }, [receiptData, navigate])

  if (!receiptData) {
    return null
  }

  const calculatedTotal = editableItems.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0,
  )

  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount)

  const updateItem = <K extends keyof EditableItem>(
    index: number,
    field: K,
    value: EditableItem[K],
  ) => {
    setEditableItems((prev) =>
      prev.map((item, i) => (i === index ? { ...item, [field]: value } : item)),
    )
  }

  const toggleItemTag = (itemIndex: number, tagId: string) => {
    setEditableItems((prev) =>
      prev.map((item, i) => {
        if (i !== itemIndex) return item
        const next = item.selectedTagIds.includes(tagId)
          ? item.selectedTagIds.filter((id) => id !== tagId)
          : [...item.selectedTagIds, tagId]
        return { ...item, selectedTagIds: next }
      }),
    )
  }

  const removeItem = (index: number) => {
    setEditableItems((prev) => prev.filter((_, i) => i !== index))
  }

  const handleSave = async () => {
    const allTagIds = Array.from(
      new Set(editableItems.flatMap((item) => item.selectedTagIds)),
    )

    if (allTagIds.length === 0) {
      return
    }

    await createMovement({
      type: 'expense',
      totalAmount: calculatedTotal,
      description,
      date,
      tagIds: allTagIds,
      isRecurring: false,
      frequency: undefined,
    })
    void navigate('/')
  }

  return (
    <div className="flex flex-col min-h-full">
      {/* Header */}
      <div className="flex items-center gap-3 px-4 pt-4 pb-2">
        <button
          type="button"
          onClick={() => void navigate('/add')}
          className="p-2 -ml-2 rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          aria-label="Cancelar y volver"
        >
          <ChevronLeft size={20} />
        </button>
        <h1 className="text-lg font-semibold text-white">Confirmar ticket</h1>
      </div>

      <div className="flex flex-col gap-5 px-4 pb-8">
        {/* Total extraído vs calculado */}
        <div className="bg-slate-800 rounded-xl p-4 flex justify-between items-center">
          <div>
            <p className="text-xs text-slate-400">Total calculado</p>
            <p className="text-2xl font-bold text-white">{formatCurrency(calculatedTotal)}</p>
          </div>
          {Math.abs(calculatedTotal - receiptData.total_amount) > 0.01 && (
            <div className="text-right">
              <p className="text-xs text-slate-400">Total del ticket</p>
              <p className="text-base font-semibold text-yellow-400">
                {formatCurrency(receiptData.total_amount)}
              </p>
            </div>
          )}
        </div>

        {/* Descripción */}
        <div>
          <label className="text-sm text-slate-400 mb-1 block" htmlFor="confirm-description">
            Descripción
          </label>
          <Input
            id="confirm-description"
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Descripción del gasto"
            className="bg-slate-800 border-slate-700 text-white placeholder:text-slate-500"
          />
        </div>

        {/* Fecha */}
        <div>
          <label className="text-sm text-slate-400 mb-1 block" htmlFor="confirm-date">
            Fecha
          </label>
          <Input
            id="confirm-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="bg-slate-800 border-slate-700 text-white"
          />
        </div>

        {/* Ítems */}
        {editableItems.length > 0 && (
          <div>
            <p className="text-sm font-medium text-slate-300 mb-2">Ítems del ticket</p>
            <div className="flex flex-col gap-3">
              {editableItems.map((item, index) => (
                <div key={index} className="bg-slate-800 rounded-xl p-4 flex flex-col gap-3">
                  <div className="flex items-center gap-2">
                    <Input
                      type="text"
                      value={item.name}
                      onChange={(e) => updateItem(index, 'name', e.target.value)}
                      placeholder="Nombre del ítem"
                      aria-label={`Nombre ítem ${index + 1}`}
                      className="bg-slate-700 border-slate-600 text-white placeholder:text-slate-500 h-8 text-sm flex-1"
                    />
                    <button
                      type="button"
                      onClick={() => removeItem(index)}
                      className="p-1.5 text-slate-400 hover:text-red-400 transition-colors"
                      aria-label={`Eliminar ítem ${index + 1}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="flex-1">
                      <Input
                        type="number"
                        step="0.01"
                        value={item.price}
                        onChange={(e) => updateItem(index, 'price', parseFloat(e.target.value) || 0)}
                        placeholder="Precio"
                        aria-label={`Precio ítem ${index + 1}`}
                        className="bg-slate-700 border-slate-600 text-white placeholder:text-slate-500 h-8 text-sm"
                      />
                    </div>

                    {/* Stepper de cantidad */}
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateItem(index, 'quantity', Math.max(1, item.quantity - 1))}
                        className="p-1 rounded bg-slate-700 text-slate-300 hover:bg-slate-600 transition-colors"
                        aria-label="Disminuir cantidad"
                      >
                        <Minus size={12} />
                      </button>
                      <span className="w-6 text-center text-sm font-medium text-white">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateItem(index, 'quantity', item.quantity + 1)}
                        className="p-1 rounded bg-slate-700 text-slate-300 hover:bg-slate-600 transition-colors"
                        aria-label="Aumentar cantidad"
                      >
                        <Plus size={12} />
                      </button>
                    </div>

                    <span className="text-sm text-slate-400 min-w-[60px] text-right">
                      {formatCurrency(item.price * item.quantity)}
                    </span>
                  </div>

                  {/* Tags sugeridos */}
                  {tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {tags.slice(0, 8).map((tag) => (
                        <TagBadge
                          key={tag.id}
                          tag={tag}
                          selected={item.selectedTagIds.includes(tag.id)}
                          size="sm"
                          onClick={() => toggleItemTag(index, tag.id)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Botones */}
        <div className="flex flex-col gap-3 pt-2">
          <Button
            type="button"
            onClick={handleSave}
            disabled={isCreating || editableItems.flatMap((i) => i.selectedTagIds).length === 0}
            className="w-full h-12 text-base font-semibold"
          >
            {isCreating ? (
              <span className="flex items-center gap-2">
                <LoadingSpinner size="sm" /> Guardando...
              </span>
            ) : (
              'Confirmar y Guardar'
            )}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="w-full border-slate-700 text-slate-300 hover:bg-slate-800"
            onClick={() => void navigate('/add')}
          >
            Cancelar
          </Button>
        </div>
      </div>
    </div>
  )
}
