import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'

const queryClient = new QueryClient()

export default function App() {
  return (
    <BrowserRouter>
      <QueryClientProvider client={queryClient}>
        <div className="flex min-h-screen items-center justify-center">
          <Button>CoinAI</Button>
        </div>
      </QueryClientProvider>
    </BrowserRouter>
  )
}
