import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider } from '@/features/auth/AuthProvider'
import LoginPage from '@/pages/auth/LoginPage'
import RequireAuth from '@/components/RequireAuth'

const queryClient = new QueryClient()

function DashboardPlaceholder() {
  return (
    <div className="max-w-sm mx-auto min-h-screen bg-slate-900 text-white flex items-center justify-center">
      <p className="text-slate-400">Dashboard — Fase 4</p>
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<RequireAuth />}>
              <Route path="/" element={<DashboardPlaceholder />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </QueryClientProvider>
    </BrowserRouter>
  )
}
