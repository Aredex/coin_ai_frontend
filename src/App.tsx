import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider } from '@/features/auth/AuthProvider'
import LoginPage from '@/pages/auth/LoginPage'
import RequireAuth from '@/components/RequireAuth'
import AppShell from '@/components/layout/AppShell'
import SyncEngine from '@/features/sync/SyncEngine'
import { useRecurringLazySync } from '@/features/recurring/useRecurringLazySync'
import DashboardPage from '@/pages/dashboard/DashboardPage'
import AddPage from '@/pages/add/AddPage'
import ManualEntryPage from '@/pages/add/ManualEntryPage'
import ScanPage from '@/pages/add/ScanPage'
import ConfirmPage from '@/pages/add/ConfirmPage'
import HistoryPage from '@/pages/history/HistoryPage'
import MovementDetailPage from '@/pages/history/MovementDetailPage'
import SettingsPage from '@/pages/settings/SettingsPage'
import BudgetPage from '@/pages/settings/BudgetPage'
import RecurringPage from '@/pages/settings/RecurringPage'
import ProfilePage from '@/pages/settings/ProfilePage'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5,
      gcTime: 1000 * 60 * 60 * 24,
      retry: 1,
      refetchOnWindowFocus: false,
      networkMode: 'offlineFirst',
    },
    mutations: {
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
                <Route path="/" element={<DashboardPage />} />
                <Route path="/add" element={<AddPage />} />
                <Route path="/add/manual" element={<ManualEntryPage />} />
                <Route path="/add/scan" element={<ScanPage />} />
                <Route path="/add/confirm" element={<ConfirmPage />} />
                <Route path="/history" element={<HistoryPage />} />
                <Route path="/history/:id" element={<MovementDetailPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="/settings/budget" element={<BudgetPage />} />
                <Route path="/settings/recurring" element={<RecurringPage />} />
                <Route path="/settings/profile" element={<ProfilePage />} />
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </QueryClientProvider>
    </BrowserRouter>
  )
}
