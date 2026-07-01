import { useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft, Upload, FileImage, AlertCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import LoadingSpinner from '@/components/shared/LoadingSpinner'
import { api } from '@/lib/api'

type ScanState = 'idle' | 'loading' | 'error'

const ACCEPTED_MIME = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf']

export default function ScanPage() {
  const navigate = useNavigate()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [file, setFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [scanState, setScanState] = useState<ScanState>('idle')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const isOffline = !navigator.onLine

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0]
    if (!selected) return

    if (!ACCEPTED_MIME.includes(selected.type)) {
      setErrorMessage('Formato no soportado. Usa PNG, JPG, WEBP o PDF.')
      setScanState('error')
      return
    }

    setFile(selected)
    setErrorMessage(null)
    setScanState('idle')

    if (selected.type.startsWith('image/')) {
      const url = URL.createObjectURL(selected)
      setPreviewUrl(url)
    } else {
      setPreviewUrl(null)
    }
  }

  const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10 MB

  const handleAnalyze = async () => {
    if (!file) return

    if (file.size > MAX_FILE_SIZE) {
      setErrorMessage('El archivo supera el límite de 10MB')
      return
    }

    setScanState('loading')
    setErrorMessage(null)

    try {
      const formData = new FormData()
      formData.append('file', file)

      // Omit Content-Type: Axios detects FormData and sets the correct
      // multipart/form-data boundary automatically. Setting it manually
      // strips the boundary and breaks multer on the backend.
      const response = await api.post<{ success: boolean; data: unknown }>(
        '/api/ai/parse-receipt',
        formData,
      )

      void navigate('/add/confirm', { state: { receiptData: response.data.data } })
    } catch (err: unknown) {
      setScanState('error')
      if (
        err instanceof Error
      ) {
        setErrorMessage(err.message)
      } else {
        setErrorMessage('Error al analizar el ticket. Intenta de nuevo.')
      }
    }
  }

  const handleRetry = () => {
    setScanState('idle')
    setErrorMessage(null)
  }

  if (isOffline) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] px-6 gap-4 text-center">
        <AlertCircle className="size-12 text-yellow-500" aria-hidden="true" />
        <p className="text-white font-medium text-lg">Sin conexión</p>
        <p className="text-slate-400 text-sm">
          Esta función requiere conexión a internet para analizar el ticket con IA.
        </p>
        <Button
          variant="outline"
          className="border-slate-600 text-white hover:bg-slate-800"
          onClick={() => void navigate('/add/manual')}
        >
          Ingresar manualmente
        </Button>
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
        <h1 className="text-lg font-semibold text-white">Escanear ticket</h1>
      </div>

      <div className="flex flex-col gap-5 px-4 pb-8">
        {/* Área de upload */}
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex flex-col items-center justify-center gap-3 border-2 border-dashed border-slate-600 rounded-2xl p-8 text-center hover:border-slate-400 transition-colors bg-slate-800/50"
          aria-label="Seleccionar archivo"
        >
          {previewUrl ? (
            <img
              src={previewUrl}
              alt="Vista previa del ticket"
              className="max-h-48 rounded-lg object-contain"
            />
          ) : (
            <>
              {file && !previewUrl ? (
                <FileImage className="size-10 text-slate-400" aria-hidden="true" />
              ) : (
                <Upload className="size-10 text-slate-500" aria-hidden="true" />
              )}
              <p className="text-sm text-slate-400">
                {file ? file.name : 'Toca para seleccionar una imagen o PDF'}
              </p>
              <p className="text-xs text-slate-600">PNG, JPG, WEBP, PDF · máx 10MB</p>
            </>
          )}
          {file && previewUrl && (
            <p className="text-xs text-slate-400 mt-1">{file.name}</p>
          )}
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,application/pdf"
          className="hidden"
          aria-hidden="true"
          onChange={handleFileChange}
        />

        {/* Estado de error */}
        {scanState === 'error' && (
          <div className="flex flex-col gap-3 items-center bg-red-950/30 border border-red-800 rounded-xl p-4 text-center">
            <AlertCircle className="size-6 text-red-400" aria-hidden="true" />
            <p className="text-sm text-red-300">
              {errorMessage ?? 'No se pudo analizar el ticket.'}
            </p>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                className="border-red-700 text-red-300 hover:bg-red-950"
                onClick={handleRetry}
              >
                Reintentar
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="border-slate-600 text-slate-300 hover:bg-slate-800"
                onClick={() => void navigate('/add/manual')}
              >
                Ingresar manualmente
              </Button>
            </div>
          </div>
        )}

        {/* Botón analizar */}
        <Button
          type="button"
          disabled={!file || scanState === 'loading'}
          className="w-full h-12 text-base font-semibold bg-primary hover:bg-primary/90"
          onClick={handleAnalyze}
        >
          {scanState === 'loading' ? (
            <span className="flex items-center gap-2">
              <LoadingSpinner size="sm" />
              Extrayendo datos del ticket...
            </span>
          ) : (
            'Analizar con IA'
          )}
        </Button>

        {/* Link manual */}
        <p className="text-center text-sm text-slate-500">
          ¿Prefieres ingresar los datos tú mismo?{' '}
          <button
            type="button"
            onClick={() => void navigate('/add/manual')}
            className="text-slate-300 underline underline-offset-2 hover:text-white transition-colors"
          >
            Entrada manual
          </button>
        </p>
      </div>
    </div>
  )
}
