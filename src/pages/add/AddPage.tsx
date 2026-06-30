import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Camera, Keyboard } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'

type MovementType = 'expense' | 'income'

export default function AddPage() {
  const navigate = useNavigate()
  const [movementType, setMovementType] = useState<MovementType>('expense')

  const handleManual = () => {
    void navigate('/add/manual', { state: { type: movementType } })
  }

  const handleScan = () => {
    void navigate('/add/scan', { state: { type: movementType } })
  }

  return (
    <div className="flex flex-col gap-6 px-4 pt-4 pb-6">
      <div>
        <h1 className="text-xl font-semibold text-white">Registrar movimiento</h1>
        <p className="text-sm text-slate-400 mt-0.5">Elige cómo quieres ingresar el movimiento</p>
      </div>

      {/* Toggle Gasto / Ingreso */}
      <div className="flex rounded-lg bg-slate-800 p-1 gap-1" role="group" aria-label="Tipo de movimiento">
        <button
          type="button"
          onClick={() => setMovementType('expense')}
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
          onClick={() => setMovementType('income')}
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

      {/* Cards de modo */}
      <div className="flex flex-col gap-4">
        <button type="button" onClick={handleScan} className="w-full text-left" aria-label="Escanear ticket">
          <Card className="bg-slate-800 border-slate-700 hover:border-slate-500 transition-all active:scale-[0.99]">
            <CardContent className="flex items-center gap-4 py-6">
              <div className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-slate-700 text-2xl">
                <Camera className="size-7 text-slate-200" aria-hidden="true" />
              </div>
              <div>
                <p className="font-semibold text-white text-base">Escanear ticket</p>
                <p className="text-sm text-slate-400 mt-0.5">
                  Sube una foto o PDF y la IA extrae los datos
                </p>
              </div>
            </CardContent>
          </Card>
        </button>

        <button type="button" onClick={handleManual} className="w-full text-left" aria-label="Entrada manual">
          <Card className="bg-slate-800 border-slate-700 hover:border-slate-500 transition-all active:scale-[0.99]">
            <CardContent className="flex items-center gap-4 py-6">
              <div className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-slate-700 text-2xl">
                <Keyboard className="size-7 text-slate-200" aria-hidden="true" />
              </div>
              <div>
                <p className="font-semibold text-white text-base">Entrada manual</p>
                <p className="text-sm text-slate-400 mt-0.5">
                  Ingresa monto, categoría y descripción
                </p>
              </div>
            </CardContent>
          </Card>
        </button>
      </div>
    </div>
  )
}
