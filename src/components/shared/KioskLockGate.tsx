import { useEffect, useState, type ReactNode } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { KioskExitGate } from '@/components/clock/KioskExitGate'
import { isStaffRole } from '@/data/roles'
import { useDataStore } from '@/store/dataStore'
import { resolveKiosk } from '@/lib/kiosk'
import {
  PANEL_UNLOCK_MS,
  getDeviceUse,
  isPanelUnlocked,
  isSharedMode,
  panelLock,
  touchPanel,
  unlockPanel,
} from '@/lib/deviceUse'

/**
 * Keeps a device that works as the reloj checador out of the panel. Opening the app there (the home
 * icon, the address, the back button) goes to the clock; the panel opens only after the exit code
 * ("Salir" on the clock, or a tap on its logo) and closes again after 15 minutes without touching it.
 *
 * A device left in "shared" mode (signed in with a company account and showing the clock or the employee
 * portal) is kept out of the panel too, but there the code is asked right here instead of sending
 * the person to the clock.
 *
 * Demo mode and ordinary computers (no "kiosk" mark, not shared) are untouched.
 */
export function KioskLockGate({ children }: { children: ReactNode }) {
  const mode = useDataStore((s) => s.mode)
  const { pathname } = useLocation()
  const [, tick] = useState(0)
  const role = useDataStore((s) => s.currentUser.role)
  const kiosk = mode === 'live' && getDeviceUse() === 'kiosk'
  const lock = mode === 'live' ? panelLock(getDeviceUse(), isSharedMode() && isStaffRole(role), isPanelUnlocked()) : null

  // Whoever is working in the panel keeps it open; leaving it idle closes it.
  useEffect(() => {
    if (!kiosk) return
    const keep = () => {
      if (isPanelUnlocked()) touchPanel()
    }
    window.addEventListener('pointerdown', keep)
    window.addEventListener('keydown', keep)
    const id = window.setInterval(() => tick((n) => n + 1), Math.min(30_000, PANEL_UNLOCK_MS / 2))
    return () => {
      window.removeEventListener('pointerdown', keep)
      window.removeEventListener('keydown', keep)
      clearInterval(id)
    }
  }, [kiosk])
  useEffect(() => {
    if (kiosk && isPanelUnlocked()) touchPanel()
  }, [kiosk, pathname])

  if (lock === 'kiosk') return <Navigate to="/clock" replace />
  if (lock === 'shared') return <SharedDeviceLock onUnlocked={() => tick((n) => n + 1)} />
  return <>{children}</>
}

/** The panel behind a device that was showing the clock or the employee portal: it opens only with the exit code. */
function SharedDeviceLock({ onUnlocked }: { onUnlocked: () => void }) {
  const navigate = useNavigate()
  const company = useDataStore((s) => s.company)
  return (
    <div className="min-h-dvh bg-slate-50">
      <KioskExitGate
        open
        expectedPin={resolveKiosk(company.attendanceSettings).exitPin}
        message="Este equipo estaba en modo reloj o empleado. Escribe el código de salida para abrir el panel."
        onClose={() => navigate('/bienvenida', { replace: true })}
        onSuccess={() => {
          unlockPanel()
          onUnlocked()
        }}
      />
    </div>
  )
}
