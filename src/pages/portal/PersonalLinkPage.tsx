import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { KeyRound, Loader2 } from 'lucide-react'
import { AuthShell } from '@/pages/auth/AuthShell'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { InstallAppBanner } from '@/components/shared/InstallAppBanner'
import { isStaffRole } from '@/data/roles'
import { enterSharedMode, getDeviceUse, isSharedMode } from '@/lib/deviceUse'
import { portalApi } from '@/services/portal/portalApi'
import { readPortalToken, readRememberedLink, rememberLink, savePortalToken } from '@/services/portal/portalSession'
import { useAuthStore } from '@/store/authStore'
import { useDataStore } from '@/store/dataStore'

/**
 * The employee's secret link (/e/…): it says nothing about who it belongs to until it is opened, and from
 * there only the PIN is typed.
 */
export function PersonalLinkPage() {
  const { code = '' } = useParams()
  const navigate = useNavigate()
  const signedIn = useAuthStore((s) => s.status === 'authenticated')
  const liveStaff = useDataStore((s) => s.mode === 'live' && isStaffRole(s.currentUser.role))
  // Same rule as the activation screen: with a company account signed in, the panel now needs the exit code.
  useEffect(() => {
    if (signedIn && liveStaff) enterSharedMode()
  }, [signedIn, liveStaff])
  const personalDevice = !(signedIn && liveStaff) && getDeviceUse() !== 'kiosk' && !isSharedMode()

  const [owner, setOwner] = useState<{ name: string; company: string } | null | 'loading' | 'offline'>('loading')
  const [attempt, setAttempt] = useState(0)
  const [pin, setPin] = useState('')
  const [keep, setKeep] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // Already in on this phone with this very link: straight to their screen.
  const [alreadyIn] = useState(() => !!readPortalToken() && readRememberedLink() === code)

  useEffect(() => {
    if (alreadyIn) return
    let current = true
    setOwner('loading')
    portalApi
      .linkInfo(code)
      .then((info) => {
        if (!current) return
        setOwner(info)
        // A link that was replaced must not keep coming back.
        if (!info && readRememberedLink() === code) rememberLink(null)
      })
      .catch((e: unknown) => {
        if (!current) return
        setError(e instanceof Error ? e.message : 'No se pudo abrir el link.')
        setOwner('offline')
      })
    return () => {
      current = false
    }
  }, [code, alreadyIn, attempt])

  if (alreadyIn) return <Navigate to="/empleado" replace />

  const enter = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (!pin) {
      setError('Escribe tu PIN.')
      return
    }
    setBusy(true)
    try {
      const token = await portalApi.loginWithLink(code, pin)
      savePortalToken(token, personalDevice && keep)
      if (personalDevice) rememberLink(code)
      // The address keeps the link: an iPhone icon added from here opens with it.
      navigate(`/empleado?e=${encodeURIComponent(code)}`, { replace: true })
    } catch (err) {
      setPin('')
      setError(err instanceof Error ? err.message : 'No se pudo entrar.')
    } finally {
      setBusy(false)
    }
  }

  const found = owner && typeof owner === 'object' ? owner : null

  return (
    <AuthShell
      bare={!(signedIn && liveStaff)}
      title={found ? `Hola, ${found.name}` : 'Mi asistencia'}
      description={found ? `Portal de empleados de ${found.company}.` : 'Portal de empleados.'}
      footer={
        <Link to="/activar?modo=empleado" className="font-semibold text-sky-700 hover:underline">
          Entrar con RFC y número de empleado
        </Link>
      }
    >
      {owner === 'loading' ? (
        <p className="flex items-center justify-center gap-2 py-6 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin" /> Abriendo tu link…
        </p>
      ) : owner === 'offline' ? (
        <div className="space-y-3 text-center">
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
          <Button
            onClick={() => {
              setError('')
              setAttempt((n) => n + 1)
            }}
          >
            Reintentar
          </Button>
        </div>
      ) : !found ? (
        <p role="alert" className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
          Este link ya no sirve. Pide uno nuevo en tu empresa.
        </p>
      ) : (
        <form onSubmit={enter} className="space-y-4">
          {personalDevice ? <InstallAppBanner audience="employee" floating /> : null}
          <div className="space-y-1.5">
            <Label>Tu PIN</Label>
            <Input
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              maxLength={8}
              autoFocus
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              placeholder="••••"
              className="text-center text-lg tracking-[0.4em]"
            />
          </div>
          {personalDevice ? (
            <label className="flex items-start gap-2 text-sm text-slate-700">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-slate-900" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
              <span>
                Mantener mi sesión en este celular
                <span className="block text-xs text-slate-500">No te volverá a pedir el PIN en 30 días. Quítalo si el celular no es tuyo.</span>
              </span>
            </label>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <Button type="submit" size="lg" className="w-full" disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
            Entrar
          </Button>
        </form>
      )}
    </AuthShell>
  )
}
