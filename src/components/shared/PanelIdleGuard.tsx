import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { toast } from '@/components/ui/toast'
import { isStaffRole } from '@/data/roles'
import { getDeviceUse } from '@/lib/deviceUse'
import { idleState, secondsLeft } from '@/lib/idle'
import { signOutLive } from '@/services/live/liveApi'
import { useDataStore } from '@/store/dataStore'

const ACTIVITY = ['pointerdown', 'pointermove', 'keydown', 'scroll', 'touchstart'] as const

/**
 * Closes the company's panel after a while without being touched, so a computer left open does not give
 * its panel to whoever walks by. A minute before, it asks "¿Sigues ahí?". Never on a device marked as the reloj
 * checador: that tablet stays signed in on purpose (its panel already locks by itself, see KioskLockGate).
 */
export function PanelIdleGuard() {
  const mode = useDataStore((s) => s.mode)
  const role = useDataStore((s) => s.currentUser.role)
  const switchToDemo = useDataStore((s) => s.switchToDemo)
  const navigate = useNavigate()
  const [left, setLeft] = useState<number | null>(null)
  const last = useRef(0)
  const warning = useRef(false)
  const active = mode === 'live' && isStaffRole(role) && getDeviceUse() !== 'kiosk'

  useEffect(() => {
    if (!active) return
    last.current = Date.now()
    const touch = () => {
      // While the question is on screen only its buttons count, a bump of the mouse must not dismiss it.
      if (!warning.current) last.current = Date.now()
    }
    const check = () => {
      const now = Date.now()
      const state = idleState(now, last.current)
      if (state === 'expired') {
        warning.current = false
        setLeft(null)
        toast.info('Cerramos tu sesión', 'Pasó mucho tiempo sin usar el panel. Entra otra vez para continuar.')
        void signOutLive()
          .catch(() => undefined)
          .finally(() => {
            switchToDemo()
            navigate('/login', { replace: true })
          })
        return
      }
      warning.current = state === 'warning'
      setLeft(state === 'warning' ? secondsLeft(now, last.current) : null)
    }
    for (const e of ACTIVITY) window.addEventListener(e, touch, { passive: true })
    const timer = window.setInterval(check, 1000)
    return () => {
      for (const e of ACTIVITY) window.removeEventListener(e, touch)
      window.clearInterval(timer)
    }
  }, [active, switchToDemo, navigate])

  const stay = () => {
    last.current = Date.now()
    warning.current = false
    setLeft(null)
  }
  const leave = () => {
    warning.current = false
    setLeft(null)
    void signOutLive()
      .catch(() => undefined)
      .finally(() => {
        switchToDemo()
        navigate('/login', { replace: true })
      })
  }

  return (
    <Dialog open={active && left !== null} onOpenChange={(open) => !open && stay()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>¿Sigues ahí?</DialogTitle>
          <DialogDescription>
            Por seguridad, cerraremos tu sesión en {left ?? 0} segundos porque no has usado el panel.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="secondary" onClick={leave}>
            Cerrar sesión
          </Button>
          <Button onClick={stay}>Seguir trabajando</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
