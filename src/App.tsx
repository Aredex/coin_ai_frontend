import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider } from '@/features/auth/AuthProvider'
import LoginPage from '@/pages/auth/LoginPage'
import RequireAuth from '@/components/RequireAuth'
import AppShell from '@/components/layout/AppShell'
import SyncEngine from '@/features/sync/SyncEngine'
import { useRecurringLazySync } from '@/features/recurring/useRecurringLazySync'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5,
      gcTime: 1000 * 60 * 60 * 24,
      retry: 1,
      refetchOnWindowFocus: false,
      networkMode: 'offlineFirst',
    },
  },
})

function RecurringSync() {
  useRecurringLazySync()
  return null
}

export default function App() {
  return (
    <BrowserRouter>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <SyncEngine />
          <RecurringSync />
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<RequireAuth />}>
              <Route element={<AppShell />}>
                <Route path="/" element={<div className="p-4 text-slate-400">Dashboard — Fase 5</div>} />
                <Route path="/add" element={<div className="p-4 text-slate-400">Agregar — Fase 5</div>} />
                <Route path="/history" element={<div className="p-4 text-slate-400">Historial — Fase 5</div>} />
                <Route path="/settings" element={<div className="p-4 text-slate-400">Ajustes — Fase 5</div>} />
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </QueryClientProvider>
    </BrowserRouter>
  )
}
