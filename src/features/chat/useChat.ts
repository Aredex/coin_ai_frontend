import { useState, useCallback } from 'react'
import { api } from '@/lib/api'

export interface ChatMessage {
  role: 'user' | 'model'
  content: string
}

interface ChatResponse {
  success: boolean
  data: {
    reply: string
    toolsUsed?: string[]
  }
}

export function useChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const sendMessage = useCallback(
    async (text: string) => {
      if (!navigator.onLine) {
        setError('El asistente IA requiere conexión a internet')
        return
      }

      const trimmed = text.trim()
      if (!trimmed) return

      const userMessage: ChatMessage = { role: 'user', content: trimmed }
      setMessages((prev) => [...prev, userMessage])
      setIsLoading(true)
      setError(null)

      try {
        const history: ChatMessage[] = messages.slice(-20).map((m) => ({
          role: m.role,
          content: m.content,
        }))

        const response = await api.post<ChatResponse>('/api/ai/chat', {
          message: trimmed,
          history,
        })

        const modelMessage: ChatMessage = {
          role: 'model',
          content: response.data.data.reply,
        }
        setMessages((prev) => [...prev, modelMessage])
      } catch {
        setError('No se pudo conectar con el asistente. Intenta de nuevo.')
      } finally {
        setIsLoading(false)
      }
    },
    [messages],
  )

  const clearMessages = useCallback(() => {
    setMessages([])
    setError(null)
  }, [])

  return { messages, isLoading, error, sendMessage, clearMessages }
}
