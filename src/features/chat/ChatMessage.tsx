import { Bot, User } from 'lucide-react'
import type { ChatMessage as ChatMessageType } from './useChat'

interface ChatMessageProps {
  message: ChatMessageType
}

export default function ChatMessage({ message }: ChatMessageProps) {
  const isUser = message.role === 'user'

  return (
    <div
      className={`flex items-end gap-2 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}
      role="article"
      aria-label={isUser ? 'Tu mensaje' : 'Respuesta del asistente'}
    >
      <div
        className={`flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center ${
          isUser ? 'bg-emerald-600' : 'bg-slate-700'
        }`}
        aria-hidden="true"
      >
        {isUser ? (
          <User size={14} className="text-white" />
        ) : (
          <Bot size={14} className="text-slate-300" />
        )}
      </div>

      <div
        className={`max-w-[75%] px-3 py-2.5 rounded-2xl text-sm leading-relaxed transition-all ${
          isUser
            ? 'bg-emerald-600 text-white rounded-br-sm'
            : 'bg-slate-700 text-slate-100 rounded-bl-sm'
        }`}
      >
        {message.content}
      </div>
    </div>
  )
}
