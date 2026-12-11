import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Building2, CreditCard, Loader2, LogOut, Plus, RefreshCw, Settings2 } from 'lucide-react'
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
  STATE_LABEL,
  companyState,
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
import {
  adminSession,
  adminSignIn,
  adminSignOut,
  adminVerifyCode,
  createCompany,
  listCompanies,
  registerPayment,
  setSubscription,
  supportThreads,
  type AdminSession,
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
  useIdleSignOut(session?.step === 'ready', signOut)

  if (session === undefined) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    )
  }
  if (!session) return <SignIn onSignedIn={setSession} initialError={bootError} />
  if (session.step !== 'ready') return <SecondStep session={session} onDone={setSession} onCancel={signOut} />
  return <Panel email={session.email} onSignOut={signOut} />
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
  const { busy, error, run } = useAction()
  const submit = run(async () => onDone(await adminVerifyCode(session.factorId, code)))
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

type Open = { kind: 'new' } | { kind: 'payment' | 'plan'; company: PlatformCompany } | null

function Panel({ email, onSignOut }: { email: string; onSignOut: () => void }) {
  const [companies, setCompanies] = useState<PlatformCompany[] | null>(null)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<Open>(null)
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

  const count = (...states: CompanyState[]) => (companies ?? []).filter((c) => states.includes(companyState(c))).length
  const close = () => setOpen(null)
  const done = () => {
    close()
    void reload()
  }

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <NexotimeLogo tone="dark" />
            <Badge variant="secondary">Administración</Badge>
          </div>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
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
                          <Building2 className="h-4 w-4 text-muted-foreground" />
                          <h2 className="font-semibold">{c.name}</h2>
                          <Badge variant={STATE_BADGE[state]}>{STATE_LABEL[state]}</Badge>
                          <Badge variant="outline">{PLAN_LABEL[c.plan]}</Badge>
                        </div>
                        <p className="mt-1 break-all text-sm text-muted-foreground">
                          {c.owner_name ?? 'Sin responsable'} · {c.owner_email ?? 'sin correo'}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <Button size="sm" onClick={() => setOpen({ kind: 'payment', company: c })}>
                          <CreditCard className="h-4 w-4" /> Registrar pago
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => setOpen({ kind: 'plan', company: c })}>
                          <Settings2 className="h-4 w-4" /> Cambiar
                        </Button>
                      </div>
                    </div>
                    <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                      <Datum label="Vence" value={expiryOf(c) ? date(expiryOf(c)) : 'Sin fecha'} />
                      <Datum label="Empleados activos" value={c.active_employees} />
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
      <Dialog open={open?.kind === 'plan'} onOpenChange={close}>
        <DialogContent>{open?.kind === 'plan' ? <PlanForm company={open.company} onDone={done} /> : null}</DialogContent>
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

function NewCompanyForm({ onClose }: { onClose: () => void }) {
  const [companyName, setCompanyName] = useState('')
  const [ownerName, setOwnerName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState(() => temporaryPassword())
  const [plan, setPlan] = useState<SubscriptionPlan>('profesional')
  const [status, setStatus] = useState<'active' | 'trialing'>('active')
  const [until, setUntil] = useState(() => inDays(30))
  const [timezone, setTimezone] = useState('America/Tijuana')
  const [created, setCreated] = useState('')
  const { busy, error, run } = useAction()

  const submit = run(async () => {
    const result = await createCompany({
      companyName,
      ownerName,
      email,
      password,
      plan,
      status,
      until: endOfDayIso(until),
      timezone,
    })
    setCreated(welcomeMessage(window.location.origin, email.trim().toLowerCase(), result.password))
  })

  if (created) {
    return (
      <div className="space-y-4">
        <DialogHeader>
          <DialogTitle>Empresa dada de alta</DialogTitle>
          <DialogDescription>Copie estos datos y envíelos al cliente. La contraseña no se vuelve a mostrar.</DialogDescription>
        </DialogHeader>
        <pre className="whitespace-pre-wrap break-all rounded-lg bg-secondary p-3 text-sm">{created}</pre>
        <DialogFooter>
          <Button
            variant="secondary"
            onClick={() => {
              navigator.clipboard.writeText(created).then(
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

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Nueva empresa</DialogTitle>
        <DialogDescription>Se crea la empresa y el acceso de su responsable.</DialogDescription>
      </DialogHeader>
      <Field label="Nombre de la empresa">
        <Input required value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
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
      <Field label="Zona horaria">
        <Select value={timezone} options={MX_TIMEZONES.map((z) => ({ value: z.value, label: z.label }))} onValueChange={setTimezone} />
      </Field>
      <Submit busy={busy} error={error}>
        Dar de alta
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
  const { busy, error, run } = useAction()

  const submit = run(async () => {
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
      <Submit busy={busy} error={error}>
        Guardar
      </Submit>
    </form>
  )
}
