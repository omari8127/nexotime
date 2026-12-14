import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, Check, KeyRound, Loader2, MonitorSmartphone, Smartphone } from 'lucide-react'
import { AuthShell } from '@/pages/auth/AuthShell'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { isSupabaseConfigured } from '@/lib/supabaseClient'
import { enterSharedMode, getDeviceUse, isSharedMode, setDeviceUse } from '@/lib/deviceUse'
import { InstallAppBanner } from '@/components/shared/InstallAppBanner'
import { ROLES, isStaffRole } from '@/data/roles'
import { useDataStore } from '@/store/dataStore'
import { demoPortalAccess, portalApi } from '@/services/portal/portalApi'
import { readPortalToken, readRememberedAccess, rememberAccess, rememberLink, savePortalToken } from '@/services/portal/portalSession'
import { useAuthStore } from '@/store/authStore'
import { cn } from '@/lib/utils'

type Mode = 'employee' | 'kiosk'

const MODES: Array<{ value: Mode; icon: typeof Smartphone; title: string; text: string }> = [
  {
    value: 'employee',
    icon: Smartphone,
    title: 'Empleado',
    text: 'Solo yo, desde mi celular: registro mi entrada y salida y pido vacaciones.',
  },
  {
    value: 'kiosk',
    icon: MonitorSmartphone,
    title: 'Reloj checador',
    text: 'Todos los empleados checan en este equipo (tablet o PC en la entrada).',
  },
]

/**
 * "Activación": the first thing a new device sees. It asks how this equipment will be used —
 * as one employee's own portal (number + PIN) or as the company's shared reloj checador (the
 * company's account) — and takes the person there.
 */
export function ActivationPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  // "Reloj checador" is chosen on purpose (from the welcome page or the account menu). Everyone else is an
  // employee on their way in: they see only their own form, with no door to the clock or the panel.
  const forClock = params.get('modo') === 'reloj'
  const fromWelcome = !!(useLocation().state as { fromWelcome?: boolean } | null)?.fromWelcome
  const signedIn = useAuthStore((s) => s.status === 'authenticated')
  const remembered = readRememberedAccess()
  const liveStaff = useDataStore((s) => s.mode === 'live' && isStaffRole(s.currentUser.role))
  // This page is where an employee portal or the clock starts: with a company account signed in, the panel
  // behind this device now needs the exit code.
  useEffect(() => {
    if (signedIn && liveStaff) enterSharedMode()
  }, [signedIn, liveStaff])
  const role = useDataStore((s) => s.currentUser.role)
  const sample = demoPortalAccess()

  const [picked, setMode] = useState<Mode>(forClock ? 'kiosk' : 'employee')
  const mode: Mode = forClock ? picked : 'employee'
  const [code, setCode] = useState((params.get('empresa') ?? remembered.code ?? '').toUpperCase())
  // A personal link brings the number too, so only the PIN is left to type.
  const [number, setNumber] = useState(params.get('numero') ?? remembered.number)
  const [pin, setPin] = useState('')
  // Only on the employee's own phone: never on the reloj or a computer of the company.
  const personalDevice = !(signedIn && liveStaff) && getDeviceUse() !== 'kiosk' && !isSharedMode()
  const [keep, setKeep] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // Already signed in on this phone (and the address is not someone else's): straight to their screen.
  const [alreadyIn] = useState(() => {
    const askedNumber = params.get('numero')
    const askedCompany = params.get('empresa')?.toUpperCase()
    return (
      params.get('modo') !== 'reloj' &&
      !!readPortalToken() &&
      (!askedNumber || askedNumber === remembered.number) &&
      (!askedCompany || askedCompany === remembered.code)
    )
  })
  if (alreadyIn) return <Navigate to="/empleado" replace />

  const enter = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (!code.trim() || !number.trim() || !pin) {
      setError('Escribe el RFC de tu empresa, tu número de empleado y tu PIN.')
      return
    }
    setBusy(true)
    try {
      const token = await portalApi.login(code, number, pin)
      savePortalToken(token, personalDevice && keep)
      rememberAccess({ code: code.trim().toUpperCase(), number: number.trim() })
      rememberLink(null)
      // The address keeps company and number: an iPhone icon added from here opens with them filled in.
      const query = new URLSearchParams({ empresa: code.trim().toUpperCase(), numero: number.trim() })
      navigate(`/empleado?${query}`, { replace: true })
    } catch (err) {
      setPin('')
      setError(err instanceof Error ? err.message : 'No se pudo entrar.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell
      bare={!forClock && !fromWelcome && !(signedIn && liveStaff)}
      title={forClock ? 'Activar este equipo' : 'Mi asistencia'}
      description={forClock ? 'Elige cómo se va a usar NEXOTIME aquí.' : 'Entra para registrar tu entrada y salida y pedir vacaciones.'}
      footer={
        forClock ? (
          <>
            ¿Administras la empresa?{' '}
            <Link to="/login" className="font-semibold text-sky-700 hover:underline">
              Entra al portal de administración
            </Link>
          </>
        ) : undefined
      }
    >
      {mode === 'employee' && personalDevice ? <InstallAppBanner audience="employee" floating /> : null}
      {forClock ? (
      <div role="radiogroup" aria-label="Modo de operación" className="grid gap-2.5 sm:grid-cols-2">
        {MODES.map((m) => {
          const active = mode === m.value
          return (
            <button
              key={m.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => {
                setMode(m.value)
                setError('')
              }}
              className={cn(
                'relative rounded-xl border p-3.5 text-left transition-all',
                active
                  ? 'border-slate-900 bg-slate-50 shadow-sm ring-1 ring-slate-900'
                  : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50',
              )}
            >
              <span
                className={cn(
                  'flex h-9 w-9 items-center justify-center rounded-lg transition-colors',
                  active ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700',
                )}
              >
                <m.icon className="h-[18px] w-[18px]" />
              </span>
              <span className="mt-2.5 block text-sm font-semibold text-slate-900">{m.title}</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-slate-600">{m.text}</span>
              {active ? (
                <motion.span
                  layoutId="activation-check"
                  className="absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-white"
                >
                  <Check className="h-3 w-3" strokeWidth={3} />
                </motion.span>
              ) : null}
            </button>
          )
        })}
      </div>
      ) : null}

      <AnimatePresence mode="wait" initial={false}>
        {mode === 'employee' ? (
          <motion.form
            key="employee"
            onSubmit={enter}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
            className={cn('space-y-4', forClock && 'mt-5')}
          >
            <div className="space-y-1.5">
              <Label>RFC de la empresa</Label>
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                autoCapitalize="characters"
                autoComplete="organization"
                spellCheck={false}
                maxLength={16}
                placeholder="Ej. ABC010203XY9"
                className="font-mono tracking-widest"
              />
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_120px] gap-3">
              <div className="space-y-1.5">
                <Label>Número de empleado</Label>
                <Input
                  value={number}
                  onChange={(e) => setNumber(e.target.value)}
                  autoComplete="username"
                  placeholder="Ej. 7 o EMP-007"
                />
              </div>
              <div className="space-y-1.5">
                <Label>PIN</Label>
                <Input
                  type="password"
                  inputMode="numeric"
                  autoComplete="current-password"
                  maxLength={8}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="••••"
                  className="tracking-[0.3em]"
                />
              </div>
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

            <AnimatePresence>
              {error ? (
                <motion.p
                  role="alert"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden text-sm text-destructive"
                >
                  {error}
                </motion.p>
              ) : null}
            </AnimatePresence>

            <Button type="submit" size="lg" className="w-full" disabled={busy}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
              Entrar
            </Button>

            <p className="text-xs leading-relaxed text-slate-500">
              Es el mismo PIN del reloj checador. Al registrar cada movimiento se toma una foto que revisa tu
              empresa. Si no tienes PIN, pídelo en Recursos Humanos.
            </p>
            {sample ? (
              <button
                type="button"
                onClick={() => {
                  setCode(sample.code)
                  setNumber(sample.number)
                  setPin(sample.pin)
                }}
                className="w-full rounded-lg border border-dashed border-slate-300 px-3 py-2 text-left text-xs text-slate-600 hover:bg-slate-50"
              >
                <b className="text-slate-900">Demostración:</b> toca aquí para llenar los datos de un empleado de ejemplo.
              </button>
            ) : null}
          </motion.form>
        ) : (
          <motion.div
            key="kiosk"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
            className="mt-5 space-y-4"
          >
            <ul className="space-y-2 text-sm text-slate-700">
              {[
                'Se activa con la cuenta «Reloj checador (tablet)» de tu empresa: solo puede registrar checadas.',
                'El panel de administración no se abre desde aquí sin el código de salida.',
                'Los empleados checan con rostro, QR, código de barras o número + PIN.',
                'Sigue funcionando si se va el Internet y envía las checadas al volver.',
              ].map((line) => (
                <li key={line} className="flex gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                  {line}
                </li>
              ))}
            </ul>
            {signedIn && liveStaff ? (
              <div role="note" className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900">
                <p className="font-semibold">Estás usando una cuenta de {ROLES[role].label}</p>
                <p className="mt-1 leading-relaxed">
                  Si aquí van a checar los empleados, es más seguro usar la cuenta «Reloj checador (tablet)», que no
                  puede abrir el panel. Créala en <b>Usuarios → Nuevo usuario</b>, cierra esta sesión y entra con ella.
                </p>
              </div>
            ) : null}
            <Button
              size="lg"
              className="w-full"
              onClick={() => {
                // Chose "activate this device as the clock": it becomes one, with no further question.
                if (signedIn && isSupabaseConfigured) setDeviceUse('kiosk')
                navigate(signedIn || !isSupabaseConfigured ? '/clock' : '/login?next=/clock')
              }}
            >
              {signedIn
                ? 'Activar este equipo como reloj'
                : isSupabaseConfigured
                  ? 'Entrar con la cuenta del reloj'
                  : 'Abrir el reloj de demostración'}
              <ArrowRight className="h-4 w-4" />
            </Button>
            {!signedIn && isSupabaseConfigured ? (
              <p className="text-center text-xs text-slate-500">
                ¿Solo quieres verlo?{' '}
                <Link to="/clock" className="font-semibold text-sky-700 hover:underline">
                  Abrir el reloj de demostración
                </Link>
              </p>
            ) : null}
          </motion.div>
        )}
      </AnimatePresence>
    </AuthShell>
  )
}
