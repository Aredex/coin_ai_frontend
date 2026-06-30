import { useState } from 'react'
import { MessageCircle } from 'lucide-react'
import ChatSheet from '@/features/chat/ChatSheet'

export default function AIChatFAB() {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="fixed bottom-[72px] right-4 z-[55] w-14 h-14 rounded-full bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 shadow-lg shadow-emerald-900/40 flex items-center justify-center transition-colors"
        aria-label="Abrir asistente IA"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
      >
        <MessageCircle size={24} className="text-white" />
      </button>

      <ChatSheet open={isOpen} onOpenChange={setIsOpen} />
    </>
  )
}
