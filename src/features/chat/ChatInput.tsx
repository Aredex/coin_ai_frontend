import { useState, useRef } from 'react'
import { SendHorizonal } from 'lucide-react'

interface ChatInputProps {
  onSend: (text: string) => void
  isLoading: boolean
  isDisabled?: boolean
}

export default function ChatInput({ onSend, isLoading, isDisabled = false }: ChatInputProps) {
  const [text, setText] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const canSend = text.trim().length > 0 && !isLoading && !isDisabled

  const handleSend = () => {
    if (!canSend) return
    onSend(text.trim())
    setText('')
    textareaRef.current?.focus()
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  return (
    <div className="flex items-end gap-2 px-4 py-3 border-t border-slate-700 bg-slate-900">
      <textarea
        ref={textareaRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Pregunta sobre tus finanzas..."
        disabled={isDisabled || isLoading}
        rows={1}
        className="flex-1 resize-none bg-slate-800 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-slate-500 disabled:opacity-50 min-h-[40px] max-h-[120px] leading-relaxed"
        style={{ height: 'auto' }}
        aria-label="Escribe tu mensaje"
      />
      <button
        type="button"
        onClick={handleSend}
        disabled={!canSend}
        className="flex-shrink-0 w-10 h-10 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center justify-center"
        aria-label="Enviar mensaje"
      >
        <SendHorizonal size={18} className="text-white" />
      </button>
    </div>
  )
}
