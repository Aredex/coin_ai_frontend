import { useEffect, useRef } from 'react'
import { WifiOff } from 'lucide-react'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { useOfflineStatus } from '@/hooks/useOfflineStatus'
import { useChat } from './useChat'
import ChatMessage from './ChatMessage'
import ChatInput from './ChatInput'

interface ChatSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

function TypingIndicator() {
  return (
    <div className="flex items-end gap-2" role="status" aria-label="El asistente está escribiendo">
      <div className="w-7 h-7 rounded-full bg-slate-700 flex items-center justify-center flex-shrink-0">
        <span className="text-xs">🤖</span>
      </div>
      <div className="bg-slate-700 rounded-2xl rounded-bl-sm px-4 py-3 flex items-center gap-1">
        <span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce [animation-delay:0ms]" />
        <span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce [animation-delay:150ms]" />
        <span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce [animation-delay:300ms]" />
      </div>
    </div>
  )
}

export default function ChatSheet({ open, onOpenChange }: ChatSheetProps) {
  const { isOnline } = useOfflineStatus()
  const { messages, isLoading, error, sendMessage, clearMessages } = useChat()
  const messagesEndRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [messages, open])

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      clearMessages()
    }
    onOpenChange(nextOpen)
  }

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetContent
        side="bottom"
        showCloseButton={true}
        // `data-[side=bottom]:h-[75vh]` (en vez de `h-[75vh]` plano) usa el
        // mismo modificador que `data-[side=bottom]:h-auto` de SheetContent
        // (ui/sheet.tsx). Al compartir variante y grupo de clase ("height"),
        // tailwind-merge (`cn`) sí detecta el conflicto y descarta el
        // `h-auto` de la base, dejando ganar el 75vh sin depender del orden
        // en que Tailwind emite las reglas en el CSS final (T9.11/CHAT-01).
        className="data-[side=bottom]:h-[75vh] flex flex-col bg-slate-900 border-slate-800 px-0 gap-0 rounded-t-2xl"
      >
        <SheetHeader className="px-4 pt-4 pb-3 border-b border-slate-800">
          <SheetTitle className="text-white text-base font-semibold">
            Asistente IA ✨
          </SheetTitle>
        </SheetHeader>

        {!isOnline && (
          <div
            role="alert"
            className="flex items-center gap-2 px-4 py-2.5 bg-amber-900/40 border-b border-amber-700/40"
          >
            <WifiOff size={14} className="text-amber-400 flex-shrink-0" />
            <span className="text-xs text-amber-300">
              El asistente IA requiere conexión a internet
            </span>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-3">
          {messages.length === 0 && !isLoading && (
            <div className="flex flex-col items-center justify-center h-full gap-3 text-center py-8">
              <span className="text-4xl">✨</span>
              <p className="text-sm text-slate-300 font-medium">
                ¡Hola! Pregúntame sobre tus gastos
              </p>
              <p className="text-xs text-slate-500 max-w-[220px]">
                Puedo ayudarte a analizar tu presupuesto, categorías y movimientos
              </p>
            </div>
          )}

          {messages.map((msg, i) => (
            <ChatMessage key={i} message={msg} />
          ))}

          {isLoading && <TypingIndicator />}

          {error && (
            <p role="alert" className="text-xs text-red-400 text-center py-1">
              {error}
            </p>
          )}

          <div ref={messagesEndRef} />
        </div>

        <ChatInput
          onSend={(text) => void sendMessage(text)}
          isLoading={isLoading}
          isDisabled={!isOnline}
        />
      </SheetContent>
    </Sheet>
  )
}
