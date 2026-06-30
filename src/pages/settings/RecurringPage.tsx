import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { recurringStore } from '@/lib/storage'

const RULES_KEY = 'rules'

const FREQUENCY_LABELS: Record<string, string> = {
  daily: 'Diario',
  weekly: 'Semanal',
  biweekly: 'Quincenal',
  monthly: 'Mensual',
}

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

function formatDate(dateStr: string): string {
  try {
    return new Date(dateStr).toLocaleDateString('es', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
  } catch {
    return dateStr
  }
}

export default function RecurringPage() {
  const navigate = useNavigate()
  const [rules, setRules] = useState<StoredRecurringRule[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [deleteId, setDeleteId] = useState<string | null>(null)

  const loadRules = useCallback(async () => {
    setIsLoading(true)
    const stored = await recurringStore.getItem<StoredRecurringRule[]>(RULES_KEY)
    const active = (stored ?? []).filter((r) => r.deletedAt === null)
    setRules(active)
    setIsLoading(false)
  }, [])

  useEffect(() => {
    void loadRules()
  }, [loadRules])

  const handleToggleExecution = async (id: string) => {
    const stored = await recurringStore.getItem<StoredRecurringRule[]>(RULES_KEY)
    if (!stored) return

    const updated = stored.map((rule) =>
      rule.id === id
        ? { ...rule, executionType: rule.executionType === 'auto' ? 'manual' : 'auto' as const }
        : rule,
    )

    await recurringStore.setItem(RULES_KEY, updated)
    setRules((prev) =>
      prev.map((rule) =>
        rule.id === id
          ? { ...rule, executionType: rule.executionType === 'auto' ? 'manual' : 'auto' as const }
          : rule,
      ),
    )
  }

  const handleConfirmDelete = async () => {
    if (!deleteId) return

    const stored = await recurringStore.getItem<StoredRecurringRule[]>(RULES_KEY)
    if (stored) {
      const now = new Date().toISOString()
      const updated = stored.map((rule) =>
        rule.id === deleteId ? { ...rule, deletedAt: now } : rule,
      )
      await recurringStore.setItem(RULES_KEY, updated)
    }

    setRules((prev) => prev.filter((r) => r.id !== deleteId))
    setDeleteId(null)
  }

  return (
    <div className="flex flex-col min-h-full">
      <div className="flex items-center gap-3 px-4 pt-4 pb-4 border-b border-slate-800">
        <button
          type="button"
          onClick={() => void navigate(-1)}
          className="p-2 -ml-2 rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          aria-label="Volver"
        >
          <ChevronLeft size={20} />
        </button>
        <h1 className="text-lg font-semibold text-white">Gastos recurrentes</h1>
      </div>

      <div className="flex flex-col gap-3 px-4 py-4">
        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <div className="w-6 h-6 border-2 border-slate-600 border-t-slate-300 rounded-full animate-spin" />
          </div>
        ) : rules.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3">
            <p className="text-slate-400 text-sm text-center">
              No tienes gastos recurrentes configurados
            </p>
            <p className="text-slate-600 text-xs text-center">
              Crea uno activando el toggle "¿Es recurrente?" al agregar un movimiento
            </p>
          </div>
        ) : (
          rules.map((rule) => (
            <div
              key={rule.id}
              className="flex flex-col gap-3 bg-slate-800 px-4 py-4 rounded-xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                  <span className="text-sm font-medium text-white truncate">
                    {rule.movementTemplate.description || 'Sin descripción'}
                  </span>
                  <span
                    className={`text-base font-semibold ${
                      rule.movementTemplate.type === 'expense'
                        ? 'text-red-400'
                        : 'text-emerald-400'
                    }`}
                  >
                    {rule.movementTemplate.type === 'expense' ? '-' : '+'}$
                    {rule.movementTemplate.total_amount.toFixed(2)}
                  </span>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-xs text-slate-400">
                      {FREQUENCY_LABELS[rule.frequency] ?? rule.frequency}
                    </span>
                    <span className="text-xs text-slate-600">·</span>
                    <span className="text-xs text-slate-400">
                      Próxima: {formatDate(rule.nextExecutionDate)}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setDeleteId(rule.id)}
                  className="p-2 text-slate-500 hover:text-red-400 transition-colors flex-shrink-0"
                  aria-label={`Eliminar recurrente: ${rule.movementTemplate.description}`}
                >
                  <Trash2 size={16} />
                </button>
              </div>

              <div className="flex items-center justify-between border-t border-slate-700 pt-3">
                <span className="text-xs text-slate-400">Ejecución automática</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={rule.executionType === 'auto'}
                  onClick={() => void handleToggleExecution(rule.id)}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                    rule.executionType === 'auto' ? 'bg-emerald-500' : 'bg-slate-700'
                  }`}
                  aria-label="Activar ejecución automática"
                >
                  <span
                    className={`inline-block size-4 rounded-full bg-white shadow transition-transform ${
                      rule.executionType === 'auto' ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="px-4 pb-4">
        <Button
          onClick={() =>
            void navigate('/add/manual', { state: { isRecurring: true } })
          }
          className="w-full h-12 bg-slate-800 hover:bg-slate-700 text-white border border-slate-700"
          variant="outline"
        >
          <Plus size={16} className="mr-2" />
          Añadir recurrente
        </Button>
      </div>

      <Dialog
        open={deleteId !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteId(null)
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Eliminar recurrente</DialogTitle>
            <DialogDescription>
              ¿Confirmas que quieres eliminar este gasto recurrente? Esta acción no se puede
              deshacer.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDeleteId(null)}
              className="bg-slate-800 border-slate-700 text-white hover:bg-slate-700"
            >
              Cancelar
            </Button>
            <Button
              onClick={() => void handleConfirmDelete()}
              className="bg-red-600 hover:bg-red-500 text-white"
            >
              Eliminar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
