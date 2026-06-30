import { Outlet } from 'react-router-dom'
import MobileContainer from '@/components/layout/MobileContainer'
import BottomNav from '@/components/layout/BottomNav'
import OfflineBanner from '@/components/layout/OfflineBanner'

export default function AppShell() {
  return (
    <MobileContainer>
      <OfflineBanner />
      {/* Spacer que reserva el espacio del banner fixed (40px = h-10) para que
          el contenido no quede tapado cuando la banner es visible (Fix 3) */}
      <div className="h-10" aria-hidden="true" />
      <main className="pb-16">
        <Outlet />
      </main>
      <BottomNav />
    </MobileContainer>
  )
}
