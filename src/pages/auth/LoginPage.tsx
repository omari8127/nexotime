import { PUBLIC_SIGNUP } from '@/data/signup'
import { useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Loader2, TriangleAlert, X } from 'lucide-react'
import { AuthShell } from '@/pages/auth/AuthShell'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { isSupabaseConfigured } from '@/lib/supabaseClient'
import { isStaffRole } from '@/data/roles'
import { normalizeRfc } from '@/lib/companyAccess'
import { getDeviceUse, leaveSharedMode, setDeviceUse } from '@/lib/deviceUse'
import { signIn } from '@/services/live/liveApi'
import { useDataStore } from '@/store/dataStore'
import { useAuthStore } from '@/store/authStore'
import { toast } from '@/components/ui/toast'

/** Who signed in last on this device (e-mail or RFC, never the password), so it is typed only once. */
const USER_KEY = 'nexotime.login.user'
const lastUser = () => {
  try {
    // The second key is where only the RFC used to be kept.
    return localStorage.getItem(USER_KEY) ?? localStorage.getItem('nexotime.login.rfc') ?? ''
  } catch {
    return ''
  }
}

export function LoginPage() {
  const navigate = useNavigate()
  // Where to go after signing in (e.g. "/clock" when this equipment is being set up as the reloj
  // checador). Only paths inside the app are honoured. Without one, back to the welcome page: it shows
  // "Sesión iniciada" with the company's name and the person chooses the panel, the clock or the portal
  // (it used to jump straight into the panel, or the clock on a kiosk tablet).
  const [params] = useSearchParams()
  const requested = params.get('next') ?? ''
  const next = /^\/[a-z-]*$/.test(requested) && requested !== '/' ? requested : '/bienvenida'
  const hydrateLive = useDataStore((s) => s.hydrateLive)
  const setAuthStatus = useAuthStore((s) => s.setStatus)

  // E-mail or the company's RFC, in one box.
  const [remembered] = useState(lastUser)
  const [user, setUser] = useState(remembered)
  const userField = useRef<HTMLInputElement>(null)
  // The remembered one is selected when touched: typing another replaces it instead of sticking to it.
  const selectRemembered = (input: HTMLInputElement) => {
    if (remembered && input.value === remembered) input.select()
  }
  const [password, setPassword] = useState('')
  // The reloj checador always stays signed in; anywhere else it is a choice, off unless ticked.
  const clockDevice = next === '/clock' || getDeviceUse() === 'kiosk'
  const [keep, setKeep] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (!user.trim() || !password) {
      setError('Ingresa tu correo o el RFC de tu empresa, y tu contraseña.')
      return
    }
    setLoading(true)
    try {
      const byRfc = !user.includes('@')
      const bundle = await signIn(byRfc ? normalizeRfc(user) : user.trim(), password, clockDevice || keep)
      try {
        localStorage.setItem(USER_KEY, byRfc ? normalizeRfc(user) : user.trim())
      } catch {
        // Private browsing: it is simply typed again next time.
      }
      hydrateLive(bundle)
      setAuthStatus('authenticated')
      toast.success('Bienvenido de nuevo', bundle.company.name)
      // Came in through the "Reloj checador" door: this device is now the company's clock, no questions.
      if (next === '/clock') setDeviceUse('kiosk')
      // The password was just typed: whoever did is back to working in the panel.
      leaveSharedMode()
      // Setting up the reloj with a person's account: the activation screen first, which advises the reloj one.
      navigate(next === '/clock' && isStaffRole(bundle.currentUser.role) ? '/activar?modo=reloj' : next)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell
      title={next === '/clock' ? 'Activar el reloj checador' : 'Portal de administración'}
      description={
        next === '/clock'
          ? 'Entra con la cuenta del reloj (o la de administración) de tu empresa. Este equipo quedará como reloj checador: el panel solo se abrirá con el código de salida.'
          : 'Entra al panel de tu empresa en NEXOTIME.'
      }
      footer={
        <>
          ¿Tu empresa no tiene cuenta todavía?{' '}
          <Link to={PUBLIC_SIGNUP ? '/signup' : '/bienvenida'} className="font-semibold text-sky-700 hover:underline">
            {PUBLIC_SIGNUP ? 'Crear cuenta' : 'Contáctanos'}
          </Link>
          <span className="mt-1.5 block">
            ¿Eres empleado?{' '}
            <Link to="/activar?modo=empleado" className="font-semibold text-sky-700 hover:underline">
              Entra con tu número y PIN
            </Link>
          </span>
        </>
      }
    >
      {!isSupabaseConfigured ? (
        <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm text-warning">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          La conexión a la base de datos no está configurada en este entorno todavía.
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label>Correo electrónico o RFC de la empresa</Label>
            <div className="relative">
              <Input
                ref={userField}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                value={user}
                onChange={(e) => setUser(e.target.value)}
                onFocus={(e) => selectRemembered(e.currentTarget)}
                onClick={(e) => selectRemembered(e.currentTarget)}
                placeholder="tu@empresa.com o ABC010203XY9"
                className="pr-9"
              />
              {user ? (
                <button
                  type="button"
                  aria-label="Borrar para escribir otro usuario"
                  onClick={() => {
                    setUser('')
                    setPassword('')
                    userField.current?.focus()
                  }}
                  className="absolute right-1 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : null}
            </div>
            <p className="text-xs text-slate-500">Con el RFC entra la cuenta del propietario; los demás usan su correo.</p>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between">
              <Label>Contraseña</Label>
              <Link to="/recuperar" className="text-xs font-semibold text-sky-700 hover:underline">
                ¿Olvidaste tu contraseña?
              </Link>
            </div>
            <Input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </div>
          {clockDevice ? null : (
            <label className="flex items-start gap-2.5 text-sm text-slate-700">
              <input
                type="checkbox"
                className="mt-0.5 h-5 w-5 shrink-0 accent-slate-900"
                checked={keep}
                onChange={(e) => setKeep(e.target.checked)}
              />
              <span>
                Mantener sesión iniciada en este equipo
                <span className="block text-xs text-slate-500">
                  Márcalo solo si el equipo es tuyo. Sin marcar, la sesión se cierra al cerrar la pestaña o el
                  navegador.
                </span>
              </span>
            </label>
          )}
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <Button type="submit" size="lg" className="w-full" disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Iniciar sesión
          </Button>
        </form>
      )}
    </AuthShell>
  )
}
