import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Building2, CreditCard, KeyRound, Loader2, LogOut, Plus, RefreshCw, Settings2, Trash2 } from 'lucide-react'
import { Badge, type BadgeProps } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input, Label } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { toast } from '@/components/ui/toast'
import { NexotimeLogo } from '@/components/shared/Logo'
import { Inbox } from '@/pages/admin/Inbox'
import { MX_TIMEZONES } from '@/data/timezones'
import { PLAN_LABEL } from '@/lib/license/features'
import {
  BULK_DELETE_WORD,
  STATE_LABEL,
  companyState,
  deleteConfirmationFor,
  deleteConfirmed,
  splitForDelete,
  endOfDayIso,
  expiryOf,
  inDays,
  temporaryPassword,
  toDateInput,
  welcomeMessage,
  type CompanyState,
  type PlatformCompany,
} from '@/lib/platformAdmin'
import type { SupportThread } from '@/lib/support'
import { currency } from '@/lib/utils'
import { normalizeRfc, rfcProblem } from '@/lib/companyAccess'
import {
  adminSession,
  adminSignIn,
  adminRememberedUntil,
  adminSignOut,
  adminVerifyCode,
  createCompany,
  deleteCompany,
  listCompanies,
  registerPayment,
  setOwnerPassword,
  setSubscription,
  supportThreads,
  type AdminSession,
  setEmployeeLimit
} from '@/services/admin/platformApi'
import type { SubscriptionPlan } from '@/types'

const PLANS = (Object.keys(PLAN_LABEL) as SubscriptionPlan[]).map((value) => ({
  value,
  label: value === 'basico' ? 'Básico (sin rostro, reportes ni Excel)' : PLAN_LABEL[value],
}))

const STATE_BADGE: Record<CompanyState, BadgeProps['variant']> = {
  active: 'success',
  trial: 'default',
  overdue: 'warning',
  blocked: 'destructive',
  suspended: 'muted',
}

const date = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'

const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'Algo salió mal.')

/** Closes the panel by itself after this long without touching it. */
const IDLE_LIMIT_MS = 15 * 60_000

/** The platform owner's panel. Deliberately apart from the companies' program: own sign-in, own session. */
export function PlatformAdminPage() {
  // undefined = still checking the saved session
  const [session, setSession] = useState<AdminSession | undefined>(undefined)
  const [bootError, setBootError] = useState('')

  useEffect(() => {
    document.title = 'Administración · NEXOTIME'
    const robots = document.createElement('meta')
    robots.name = 'robots'
    robots.content = 'noindex, nofollow'
    document.head.appendChild(robots)
    adminSession()
      .then(setSession)
      .catch((e) => {
        setBootError(messageOf(e))
        setSession(null)
      })
    return () => robots.remove()
  }, [])

  const signOut = useCallback(() => {
    void adminSignOut().finally(() => setSession(null))
  }, [])
  // A remembered computer is the owner's own: it stays signed in (until the 30 days or "Salir") instead of closing after 15 minutes.
  const remembered = session?.step === 'ready' && adminRememberedUntil() !== null
  useIdleSignOut(session?.step === 'ready' && !remembered, signOut)

  if (session === undefined) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    )
  }
  if (!session) return <SignIn onSignedIn={setSession} initialError={bootError} />
  if (session.step !== 'ready') return <SecondStep session={session} onDone={setSession} onCancel={signOut} />
  return <Panel email={session.email} onSignOut={signOut} rememberedUntil={adminRememberedUntil()} />
}

function useIdleSignOut(active: boolean, signOut: () => void) {
  useEffect(() => {
    if (!active) return
    let last = Date.now()
    const events = ['pointerdown', 'pointermove', 'keydown', 'scroll'] as const
    // Compared against the clock (not a countdown), so a computer that slept also signs out.
    const check = () => {
      if (Date.now() - last >= IDLE_LIMIT_MS) signOut()
    }
    const touch = () => {
      check()
      last = Date.now()
    }
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }))
    const timer = window.setInterval(check, 30_000)
    return () => {
      events.forEach((e) => window.removeEventListener(e, touch))
      window.clearInterval(timer)
    }
  }, [active, signOut])
}

function Door({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-6 py-12">
      <div className="w-full max-w-sm space-y-4 rounded-xl border border-border bg-card p-8 shadow-sm">
        <NexotimeLogo tone="dark" />
        <div>
          <h1 className="text-lg font-semibold">{title}</h1>
          <p className="text-sm text-muted-foreground">{text}</p>
        </div>
        {children}
      </div>
    </div>
  )
}

function SignIn({ onSignedIn, initialError }: { onSignedIn: (s: AdminSession) => void; initialError: string }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const { busy, error, run } = useAction(initialError)
  const submit = run(async () => onSignedIn(await adminSignIn(email.trim(), password)))

  return (
    <Door title="Administración" text="Solo para el dueño de NEXOTIME.">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Correo">
          <Input type="email" required autoFocus autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Contraseña">
          <Input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Entrar
        </Button>
      </form>
    </Door>
  )
}

function SecondStep({
  session,
  onDone,
  onCancel,
}: {
  session: Extract<AdminSession, { step: 'code' | 'enroll' }>
  onDone: (s: AdminSession) => void
  onCancel: () => void
}) {
  const [code, setCode] = useState('')
  const [remember, setRemember] = useState(false)
  const { busy, error, run } = useAction()
  const submit = run(async () => onDone(await adminVerifyCode(session.factorId, code, remember)))
  const enrolling = session.step === 'enroll'

  return (
    <Door
      title={enrolling ? 'Ligue su celular' : 'Código de su celular'}
      text={
        enrolling
          ? 'En Google Authenticator o Microsoft Authenticator agregue una cuenta escaneando este cuadro. Después escriba el código de 6 números.'
          : 'Escriba el código de 6 números que muestra su app de autenticación.'
      }
    >
      {session.step === 'enroll' ? (
        <div className="space-y-2">
          <img src={session.qr} alt="Código QR para su app de autenticación" className="mx-auto h-44 w-44 rounded-md bg-white p-2" />
          <p className="break-all text-center text-xs text-muted-foreground">¿No puede escanear? Escriba esta clave: {session.secret}</p>
        </div>
      ) : null}
      <form onSubmit={submit} className="space-y-4">
        <Field label="Código">
          <Input
            required
            autoFocus
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          />
        </Field>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 accent-primary"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
          />
          <span>
            Recordar este equipo por 30 días
            <span className="block text-xs text-muted-foreground">
              No volverá a pedir el código aquí. Úselo solo en su computadora personal; «Salir» lo olvida.
            </span>
          </span>
        </label>
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Confirmar
        </Button>
        <Button variant="ghost" size="sm" className="w-full" onClick={onCancel}>
          Cancelar
        </Button>
      </form>
    </Door>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <Label className="block space-y-1.5">
      <span>{label}</span>
      {children}
      {hint ? <span className="block text-xs font-normal text-muted-foreground">{hint}</span> : null}
    </Label>
  )
}

type Open =
  | { kind: 'new' }
  | { kind: 'payment' | 'plan'; company: PlatformCompany }
  | { kind: 'delete'; companies: PlatformCompany[] }
  | { kind: 'password'; company: PlatformCompany }
  | null

function Panel({
  email,
  onSignOut,
  rememberedUntil,
}: {
  email: string
  onSignOut: () => void
  rememberedUntil: number | null
}) {
  const [companies, setCompanies] = useState<PlatformCompany[] | null>(null)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<Open>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [view, setView] = useState<'companies' | 'messages'>('companies')
  const [threads, setThreads] = useState<SupportThread[] | null>(null)
  const [inboxError, setInboxError] = useState('')

  const reloadThreads = useCallback(async () => {
    try {
      setThreads(await supportThreads())
      setInboxError('')
    } catch (e) {
      setInboxError(messageOf(e))
    }
  }, [])

  // New messages show up by themselves while the panel is open.
  useEffect(() => {
    const first = window.setTimeout(() => void reloadThreads(), 0)
    const timer = window.setInterval(() => void reloadThreads(), 30_000)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(timer)
    }
  }, [reloadThreads])
  const unread = (threads ?? []).reduce((sum, t) => sum + t.unread, 0)

  const reload = useCallback(async () => {
    try {
      setCompanies(await listCompanies())
      setError('')
    } catch (e) {
      setError(messageOf(e))
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (companies ?? []).filter((c) => !q || `${c.name} ${c.owner_name} ${c.owner_email}`.toLowerCase().includes(q))
  }, [companies, search])

  // Only what still exists: after a delete the old ids simply stop counting.
  const selected = (companies ?? []).filter((c) => picked.has(c.id))
  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const count = (...states: CompanyState[]) => (companies ?? []).filter((c) => states.includes(companyState(c))).length
  const close = () => setOpen(null)
  const done = () => {
    close()
    void reload()
  }

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-border bg-card pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <NexotimeLogo tone="dark" />
            <Badge variant="secondary">Administración</Badge>
          </div>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            {rememberedUntil ? (
              <span className="hidden text-xs md:inline" title="Salir olvida este equipo">
                Equipo recordado hasta el {date(new Date(rememberedUntil).toISOString())}
              </span>
            ) : null}
            <span className="hidden sm:inline">{email}</span>
            <Button variant="ghost" size="sm" onClick={onSignOut}>
              <LogOut className="h-4 w-4" /> Salir
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-4 px-4 py-6">
        <div className="flex gap-2">
          <Button variant={view === 'companies' ? 'default' : 'secondary'} onClick={() => setView('companies')}>
            Empresas
          </Button>
          <Button variant={view === 'messages' ? 'default' : 'secondary'} onClick={() => setView('messages')}>
            Mensajes
            {unread > 0 ? (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-400 px-1.5 text-[11px] font-bold text-amber-950">
                {unread}
              </span>
            ) : null}
          </Button>
        </div>

        {view === 'messages' ? <Inbox threads={threads} error={inboxError} onChanged={reloadThreads} /> : null}
        {view === 'companies' ? (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Empresas" value={companies?.length ?? 0} />
              <Stat label="Activas" value={count('active')} />
              <Stat label="En prueba" value={count('trial')} />
              <Stat label="Por atender" value={count('overdue', 'blocked')} />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Input
                aria-label="Buscar empresa o correo"
                placeholder="Buscar empresa o correo"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="min-w-0 flex-1"
              />
              <Button variant="secondary" size="icon" aria-label="Actualizar la lista" onClick={() => void reload()}>
                <RefreshCw className="h-4 w-4" />
              </Button>
              <Button onClick={() => setOpen({ kind: 'new' })}>
                <Plus className="h-4 w-4" /> Nueva empresa
              </Button>
            </div>

            {companies && companies.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Button variant="ghost" size="sm" onClick={() => setPicked(new Set(shown.map((c) => c.id)))}>
                  Seleccionar las {shown.length} que se ven
                </Button>
                {selected.length > 0 ? (
                  <>
                    <Button variant="ghost" size="sm" onClick={() => setPicked(new Set())}>
                      Quitar selección
                    </Button>
                    <Button variant="destructive" size="sm" onClick={() => setOpen({ kind: 'delete', companies: selected })}>
                      <Trash2 className="h-4 w-4" /> Eliminar {selected.length === 1 ? 'la seleccionada' : `las ${selected.length} seleccionadas`}…
                    </Button>
                  </>
                ) : null}
              </div>
            ) : null}

            {error ? <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p> : null}

            {companies === null && !error ? (
              <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />
            ) : null}
            {companies && shown.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                {companies.length === 0 ? 'Todavía no hay empresas. Dé de alta la primera.' : 'Ninguna empresa coincide con la búsqueda.'}
              </p>
            ) : null}

            <ul className="space-y-3">
              {shown.map((c) => {
                const state = companyState(c)
                return (
                  <li key={c.id} className="rounded-xl border border-border bg-card p-4 shadow-xs">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="checkbox"
                            className="h-4 w-4 accent-primary"
                            aria-label={`Seleccionar ${c.name}`}
                            checked={picked.has(c.id)}
                            onChange={() => toggle(c.id)}
                          />
                          <Building2 className="h-4 w-4 text-muted-foreground" />
                          <h2 className="font-semibold">{c.name}</h2>
                          <Badge variant={STATE_BADGE[state]}>{STATE_LABEL[state]}</Badge>
                          <Badge variant="outline">{PLAN_LABEL[c.plan]}</Badge>
                        </div>
                        <p className="mt-1 break-all text-sm text-muted-foreground">
                          {c.owner_name ?? 'Sin responsable'} · {c.owner_email ?? 'sin correo'}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" onClick={() => setOpen({ kind: 'payment', company: c })}>
                          <CreditCard className="h-4 w-4" /> Registrar pago
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => setOpen({ kind: 'plan', company: c })}>
                          <Settings2 className="h-4 w-4" /> Cambiar
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => setOpen({ kind: 'password', company: c })}>
                          <KeyRound className="h-4 w-4" /> Contraseña
                        </Button>
                        <Button size="sm" variant="ghost" aria-label={`Eliminar ${c.name}`} onClick={() => setOpen({ kind: 'delete', companies: [c] })}>
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    </div>
                    <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                      <Datum label="Vence" value={expiryOf(c) ? date(expiryOf(c)) : 'Sin fecha'} />
                      <Datum label="Empleados activos" value={c.employee_limit ? `${c.active_employees} de ${c.employee_limit}` : c.active_employees} />
                      <Datum label="Pagado en total" value={currency(Number(c.total_paid))} />
                      <Datum label="Último ingreso" value={date(c.last_login_at)} />
                    </dl>
                  </li>
                )
              })}
            </ul>
          </>
        ) : null}
      </main>

      <Dialog open={open?.kind === 'new'} onOpenChange={close}>
        <DialogContent>
          <NewCompanyForm onClose={done} />
        </DialogContent>
      </Dialog>
      <Dialog open={open?.kind === 'payment'} onOpenChange={close}>
        <DialogContent>{open?.kind === 'payment' ? <PaymentForm company={open.company} onDone={done} /> : null}</DialogContent>
      </Dialog>
      <Dialog open={open?.kind === 'delete'} onOpenChange={close}>
        <DialogContent>
          {open?.kind === 'delete' ? <DeleteForm companies={open.companies} onChanged={() => void reload()} onClose={close} /> : null}
        </DialogContent>
      </Dialog>
      <Dialog open={open?.kind === 'plan'} onOpenChange={close}>
        <DialogContent>{open?.kind === 'plan' ? <PlanForm company={open.company} onDone={done} /> : null}</DialogContent>
      </Dialog>
      <Dialog open={open?.kind === 'password'} onOpenChange={close}>
        <DialogContent>{open?.kind === 'password' ? <PasswordForm company={open.company} onClose={close} /> : null}</DialogContent>
      </Dialog>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-2xl font-semibold">{value}</p>
    </div>
  )
}

function Datum({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  )
}

/** Runs a form action once, showing its error inside the dialog. */
function useAction(initialError = '') {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(initialError)
  const run = (action: () => Promise<void>) => async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run }
}

function Submit({ busy, error, children }: { busy: boolean; error: string; children: ReactNode }) {
  return (
    <>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <DialogFooter>
        <Button type="submit" disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {children}
        </Button>
      </DialogFooter>
    </>
  )
}

/** How many active employees they paid for. Empty: no limit. */
function LimitField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Field label="Máximo de empleados activos" hint="Según lo que pagó. Vacío = sin límite.">
      <Input type="number" min="1" max="10000" step="1" value={value} onChange={(e) => onChange(e.target.value)} placeholder="Ej. 20" />
    </Field>
  )
}

function NewCompanyForm({ onClose }: { onClose: () => void }) {
  const [companyName, setCompanyName] = useState('')
  const [rfc, setRfc] = useState('')
  const [ownerName, setOwnerName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState(() => temporaryPassword())
  const [plan, setPlan] = useState<SubscriptionPlan>('profesional')
  const [status, setStatus] = useState<'active' | 'trialing'>('active')
  const [until, setUntil] = useState(() => inDays(30))
  const [timezone, setTimezone] = useState('America/Tijuana')
  const [limit, setLimit] = useState('')
  const [created, setCreated] = useState('')
  const { busy, error, run } = useAction()

  const submit = run(async () => {
    const problem = rfcProblem(rfc)
    if (problem) throw new Error(problem)
    const result = await createCompany({
      rfc: normalizeRfc(rfc),
      companyName,
      ownerName,
      email,
      password,
      plan,
      status,
      until: endOfDayIso(until),
      timezone,
      employeeLimit: limit.trim() ? Number(limit) : null,
    })
    if (!result.limitSaved) {
      toast.error('El límite de empleados no se guardó', 'Ejecute en Supabase la migración 027 y póngalo con «Cambiar».')
    }
    if (!result.rfcSaved) {
      toast.error('El RFC no se guardó', 'Ejecute en Supabase la migración 024; la empresa puede capturarlo en Configuración.')
    }
    setCreated(welcomeMessage(window.location.origin, normalizeRfc(rfc), email.trim().toLowerCase(), result.password))
  })

  if (created) return <AccessMessage title="Empresa dada de alta" message={created} onClose={onClose} />

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Nueva empresa</DialogTitle>
        <DialogDescription>Se crea la empresa y el acceso de su responsable.</DialogDescription>
      </DialogHeader>
      <Field label="Nombre de la empresa">
        <Input required value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
      </Field>
      <Field label="RFC de la empresa" hint="Con él entran sus empleados.">
        <Input required maxLength={16} value={rfc} onChange={(e) => setRfc(e.target.value.toUpperCase())} />
      </Field>
      <Field label="Nombre del responsable">
        <Input required value={ownerName} onChange={(e) => setOwnerName(e.target.value)} />
      </Field>
      <Field label="Correo del responsable" hint="Con este correo va a entrar.">
        <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Field label="Contraseña temporal" hint="Mínimo 8 caracteres.">
        <Input required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Cuenta">
          <Select
            value={status}
            options={[
              { value: 'active', label: 'Activa (pagada)' },
              { value: 'trialing', label: 'De prueba' },
            ]}
            onValueChange={(v) => {
              setStatus(v as 'active' | 'trialing')
              setUntil(inDays(v === 'trialing' ? 14 : 30))
            }}
          />
        </Field>
        <Field label="Vence el">
          <Input type="date" required min={inDays(0)} value={until} onChange={(e) => setUntil(e.target.value)} />
        </Field>
      </div>
      <Field label="Plan">
        <Select value={plan} options={PLANS} onValueChange={(v) => setPlan(v as SubscriptionPlan)} />
      </Field>
      <LimitField value={limit} onChange={setLimit} />
      <Field label="Zona horaria">
        <Select value={timezone} options={MX_TIMEZONES.map((z) => ({ value: z.value, label: z.label }))} onValueChange={setTimezone} />
      </Field>
      <Submit busy={busy} error={error}>
        Dar de alta
      </Submit>
    </form>
  )
}

/** What to send the client, ready to copy. The password is only shown here. */
function AccessMessage({ title, message, onClose }: { title: string; message: string; onClose: () => void }) {
  return (
    <div className="space-y-4">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>Copie estos datos y envíelos al cliente. La contraseña no se vuelve a mostrar.</DialogDescription>
      </DialogHeader>
      <pre className="whitespace-pre-wrap break-all rounded-lg bg-secondary p-3 text-sm">{message}</pre>
      <DialogFooter>
        <Button
          variant="secondary"
          onClick={() => {
            navigator.clipboard.writeText(message).then(
              () => toast.success('Copiado', 'Péguelo en WhatsApp o en un correo.'),
              () => toast.error('No se pudo copiar', 'Seleccione el texto y cópielo.'),
            )
          }}
        >
          Copiar
        </Button>
        <Button onClick={onClose}>Listo</Button>
      </DialogFooter>
    </div>
  )
}

function PasswordForm({ company, onClose }: { company: PlatformCompany; onClose: () => void }) {
  const [password, setPassword] = useState(() => temporaryPassword())
  const [message, setMessage] = useState('')
  const { busy, error, run } = useAction()

  const submit = run(async () => {
    const access = await setOwnerPassword(company.id, password)
    setMessage(welcomeMessage(window.location.origin, normalizeRfc(access.rfc ?? ''), access.email, password))
  })

  if (message) return <AccessMessage title="Contraseña cambiada" message={message} onClose={onClose} />

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Contraseña nueva</DialogTitle>
        <DialogDescription>
          {company.name} · {company.owner_email ?? 'sin correo'}. La contraseña anterior deja de servir.
        </DialogDescription>
      </DialogHeader>
      <Field label="Contraseña nueva" hint="Mínimo 8 caracteres. Puede dejar la sugerida.">
        <Input required minLength={8} maxLength={72} autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <Submit busy={busy} error={error}>
        Cambiar contraseña
      </Submit>
    </form>
  )
}

function PaymentForm({ company, onDone }: { company: PlatformCompany; onDone: () => void }) {
  const [amount, setAmount] = useState('')
  const [months, setMonths] = useState('1')
  const [plan, setPlan] = useState<SubscriptionPlan>(company.plan)
  const [reference, setReference] = useState('')
  const { busy, error, run } = useAction()

  const submit = run(async () => {
    const end = await registerPayment({
      companyId: company.id,
      amount: Number(amount),
      months: Number(months),
      plan,
      reference,
    })
    toast.success('Pago registrado', `${company.name} queda activa hasta el ${date(end)}.`)
    onDone()
  })

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Registrar pago</DialogTitle>
        <DialogDescription>
          {company.name}. Esto solo anota un pago que usted ya recibió; no cobra nada.
        </DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Monto recibido (MXN)">
          <Input type="number" required min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="Periodo">
          <Select
            value={months}
            options={[
              { value: '1', label: '1 mes' },
              { value: '3', label: '3 meses' },
              { value: '6', label: '6 meses' },
              { value: '12', label: '1 año' },
            ]}
            onValueChange={setMonths}
          />
        </Field>
      </div>
      <Field label="Plan">
        <Select value={plan} options={PLANS} onValueChange={(v) => setPlan(v as SubscriptionPlan)} />
      </Field>
      <Field label="Referencia (opcional)" hint="Ejemplo: transferencia 1234, efectivo.">
        <Input value={reference} onChange={(e) => setReference(e.target.value)} />
      </Field>
      <Submit busy={busy} error={error}>
        Guardar pago
      </Submit>
    </form>
  )
}

function PlanForm({ company, onDone }: { company: PlatformCompany; onDone: () => void }) {
  const [plan, setPlan] = useState<SubscriptionPlan>(company.plan)
  const [status, setStatus] = useState<'active' | 'trialing' | 'canceled'>(
    company.subscription_status === 'past_due' ? 'active' : company.subscription_status,
  )
  const [until, setUntil] = useState(() => {
    const current = expiryOf(company)
    return current && Date.parse(current) > Date.now() ? toDateInput(current) : inDays(30)
  })
  const [limit, setLimit] = useState(company.employee_limit ? String(company.employee_limit) : '')
  const { busy, error, run } = useAction()

  const submit = run(async () => {
    const newLimit = limit.trim() ? Number(limit) : null
    if (newLimit !== (company.employee_limit ?? null)) await setEmployeeLimit(company.id, newLimit)
    await setSubscription({
      companyId: company.id,
      plan,
      status,
      until: status === 'canceled' ? null : endOfDayIso(until),
    })
    toast.success('Cambio guardado', company.name)
    onDone()
  })

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Cambiar cuenta</DialogTitle>
        <DialogDescription>{company.name}. No registra ningún pago ni borra datos.</DialogDescription>
      </DialogHeader>
      <Field label="Estado">
        <Select
          value={status}
          options={[
            { value: 'active', label: 'Activa' },
            { value: 'trialing', label: 'De prueba' },
            { value: 'canceled', label: 'Suspendida (no puede entrar)' },
          ]}
          onValueChange={(v) => setStatus(v as 'active' | 'trialing' | 'canceled')}
        />
      </Field>
      {status !== 'canceled' ? (
        <Field label="Vence el">
          <Input type="date" required value={until} onChange={(e) => setUntil(e.target.value)} />
        </Field>
      ) : null}
      <Field label="Plan">
        <Select value={plan} options={PLANS} onValueChange={(v) => setPlan(v as SubscriptionPlan)} />
      </Field>
      <LimitField value={limit} onChange={setLimit} />
      <Submit busy={busy} error={error}>
        Guardar
      </Submit>
    </form>
  )
}

/** Confirms and runs the deletion of one company (typing its name) or of several (typing ELIMINAR). */
function DeleteForm({
  companies,
  onChanged,
  onClose,
}: {
  companies: PlatformCompany[]
  onChanged: () => void
  onClose: () => void
}) {
  const single = companies.length === 1
  const { deletable, withPayments } = splitForDelete(companies)
  // One company: it is deleted whatever it has (a paid one with an extra tick). Several: only the unpaid ones.
  const targets = single ? companies : deletable
  const needsPaidTick = single && withPayments.length === 1
  const [typed, setTyped] = useState('')
  const [paidTick, setPaidTick] = useState(false)
  const [progress, setProgress] = useState('')
  const { busy, error, run } = useAction()
  const phrase = deleteConfirmationFor(targets)
  const employees = targets.reduce((n, c) => n + Number(c.active_employees), 0)
  const ready = deleteConfirmed(typed, targets) && (!needsPaidTick || paidTick)

  const submit = run(async () => {
    let deleted = 0
    const failed: string[] = []
    for (const c of targets) {
      setProgress(`Eliminando ${c.name}… (${deleted + failed.length + 1} de ${targets.length})`)
      try {
        await deleteCompany({ companyId: c.id, name: c.name, allowPaid: single && paidTick })
        deleted += 1
      } catch (e) {
        const message = messageOf(e)
        // The database is not ready: the same answer would repeat for every company.
        if (message.startsWith('Falta preparar')) throw new Error(message)
        failed.push(`${c.name}: ${message}`)
      }
    }
    setProgress('')
    if (deleted > 0) {
      onChanged()
      toast.success(deleted === 1 ? 'Empresa eliminada' : `${deleted} empresas eliminadas`)
    }
    if (failed.length > 0) throw new Error(`No se pudo eliminar: ${failed.join(' · ')}`)
    onClose()
  })

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>{single ? 'Eliminar empresa' : `Eliminar ${targets.length} empresas`}</DialogTitle>
        <DialogDescription>
          Se borra todo lo de {single ? 'esta empresa' : 'estas empresas'}: empleados, asistencia, fotos, incidencias,
          mensajes y pagos, y los accesos de sus usuarios. <strong>No se puede deshacer.</strong>
        </DialogDescription>
      </DialogHeader>

      <ul className="max-h-40 space-y-1 overflow-y-auto rounded-lg bg-secondary p-3 text-sm">
        {targets.slice(0, 12).map((c) => (
          <li key={c.id} className="flex justify-between gap-3">
            <span className="min-w-0 truncate font-medium">{c.name}</span>
            <span className="shrink-0 text-muted-foreground">{c.owner_email ?? 'sin correo'}</span>
          </li>
        ))}
        {targets.length > 12 ? <li className="text-muted-foreground">y {targets.length - 12} más…</li> : null}
      </ul>
      <p className="text-sm text-muted-foreground">
        {employees} {employees === 1 ? 'empleado activo' : 'empleados activos'} en total.
      </p>

      {!single && withPayments.length > 0 ? (
        <p className="rounded-lg border border-amber-400/40 bg-amber-400/10 p-3 text-sm text-amber-900 dark:text-amber-200">
          {withPayments.length === 1 ? 'Una empresa seleccionada tiene' : `${withPayments.length} empresas seleccionadas tienen`}{' '}
          pagos registrados y <strong>no se {withPayments.length === 1 ? 'incluye' : 'incluyen'}</strong>: elimínela
          {withPayments.length === 1 ? '' : 's'} una por una si de verdad quiere borrarla
          {withPayments.length === 1 ? '' : 's'} ({withPayments.map((c) => c.name).join(', ')}).
        </p>
      ) : null}

      {needsPaidTick ? (
        <label className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 accent-destructive"
            checked={paidTick}
            onChange={(e) => setPaidTick(e.target.checked)}
          />
          <span>
            Esta empresa tiene <strong>pagos registrados ({currency(Number(companies[0].total_paid))})</strong>. Entiendo que se
            borran junto con todo lo demás.
          </span>
        </label>
      ) : null}

      {targets.length > 0 ? (
        <Field label={single ? `Para confirmar, escriba el nombre: ${phrase}` : `Para confirmar, escriba ${BULK_DELETE_WORD}`}>
          <Input autoFocus autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={phrase} />
        </Field>
      ) : (
        <p className="text-sm text-muted-foreground">No queda ninguna empresa que se pueda eliminar en grupo.</p>
      )}

      {progress ? <p className="text-sm text-muted-foreground">{progress}</p> : null}
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <DialogFooter>
        <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" variant="destructive" disabled={busy || !ready}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
          Eliminar para siempre
        </Button>
      </DialogFooter>
    </form>
  )
}
