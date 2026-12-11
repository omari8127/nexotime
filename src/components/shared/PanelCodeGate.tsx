import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Loader2, ShieldCheck } from 'lucide-react'
import { AuthShell } from '@/pages/auth/AuthShell'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { cleanCode, friendlyCodeError, isCompleteCode, leavesThePanel, requiresPanelCode } from '@/lib/panelCode'
import { panelCodeStep, panelVerifyCode, signOutLive, type PanelCodeStep } from '@/services/live/liveApi'
import { useDataStore } from '@/store/dataStore'
import { usePanelLock } from '@/store/panelLockStore'

/**
 * Stands in front of the company's panel: whoever signed in (even on a computer that already had the session
 * open) must type the code from their authenticator app to get in. The code is asked on every entry: reloading
 * the page or leaving the panel (welcome page, reloj, portal) closes it again (see PanelRelock).
 */
export function PanelCodeGate({ children }: { children: ReactNode }) {
  const mode = useDataStore((s) => s.mode)
  const role = useDataStore((s) => s.currentUser.role)
  const unlocked = usePanelLock((s) => s.unlocked)

  if (!requiresPanelCode(role, mode) || unlocked) return <>{children}</>
  return <PanelCodeScreen />
}

/**
 * Always mounted (outside the routes, which are re-created on every section change): when the person goes to the
 * welcome page, the reloj, the portal or the sign-in, the panel closes, and the next entry asks for the code.
 */
export function PanelRelock() {
  const { pathname } = useLocation()
  const lock = usePanelLock((s) => s.lock)
  useEffect(() => {
    if (leavesThePanel(pathname)) lock()
  }, [pathname, lock])
  return null
}

function PanelCodeScreen() {
  const navigate = useNavigate()
  const unlock = usePanelLock((s) => s.unlock)
  const [step, setStep] = useState<PanelCodeStep | null>(null)
  const [loadError, setLoadError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    panelCodeStep()
      .then((s) => alive && setStep(s))
      .catch((e: unknown) => alive && setLoadError(friendlyCodeError(e instanceof Error ? e.message : 'No se pudo preparar el código.')))
    return () => {
      alive = false
    }
  }, [attempt])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!step || busy || !isCompleteCode(code)) return
    setBusy(true)
    setError('')
    try {
      await panelVerifyCode(step.factorId, cleanCode(code))
      unlock()
    } catch (err) {
      setError(friendlyCodeError(err instanceof Error ? err.message : 'No se pudo verificar el código.'))
      setCode('')
    } finally {
      setBusy(false)
    }
  }

  const signOut = () => {
    void signOutLive().catch(() => undefined) // AuthBoot sends the person to the sign-in page
  }

  const enrolling = step?.step === 'enroll'

  return (
    <AuthShell
      title={enrolling ? 'Protege tu cuenta' : 'Código de seguridad'}
      description={
        enrolling
          ? 'Para entrar al panel, agrega NEXOTIME a tu app de autenticación (Google Authenticator o Microsoft Authenticator): escanea este cuadro y escribe el código de 6 números que te muestra.'
          : 'Escribe el código de 6 números que muestra tu app de autenticación. Se pide cada vez que entras al panel.'
      }
      footer={
        <button type="button" className="font-semibold text-sky-700 hover:underline" onClick={() => navigate('/bienvenida')}>
          Volver al inicio
        </button>
      }
    >
      {loadError ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">{loadError}</p>
          <div className="flex gap-2">
            <Button
              className="flex-1"
              onClick={() => {
                setLoadError('')
                setAttempt((n) => n + 1)
              }}
            >
              Reintentar
            </Button>
            <Button variant="secondary" className="flex-1" onClick={signOut}>
              Cerrar sesión
            </Button>
          </div>
        </div>
      ) : !step ? (
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin" /> Preparando…
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {step.step === 'enroll' ? (
            <div className="space-y-2">
              <img src={step.qr} alt="Código QR para tu app de autenticación" className="mx-auto h-44 w-44 rounded-md bg-white p-2 ring-1 ring-slate-200" />
              <p className="break-all text-center text-xs text-slate-500">¿No puedes escanear? Escribe esta clave: {step.secret}</p>
            </div>
          ) : null}
          <div className="space-y-1.5">
            <Label>Código</Label>
            <Input
              autoFocus
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="000000"
              maxLength={7}
              className="text-center font-mono text-lg tracking-[0.35em]"
              value={code}
              onChange={(e) => setCode(cleanCode(e.target.value))}
            />
          </div>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <Button type="submit" size="lg" className="w-full" disabled={busy || !isCompleteCode(code)}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
            Entrar al panel
          </Button>
          <Button type="button" variant="ghost" size="sm" className="w-full" onClick={signOut}>
            Cerrar sesión
          </Button>
        </form>
      )}
    </AuthShell>
  )
}
