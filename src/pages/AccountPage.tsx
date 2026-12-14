import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Building, CheckCircle2, KeyRound, Loader2, Mail, UserRound } from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input, Label } from '@/components/ui/input'
import { STATUS_BADGE } from '@/components/settings/SubscriptionPanel'
import { MX_TIMEZONES } from '@/data/timezones'
import { ROLES } from '@/data/roles'
import { PLAN_LABEL } from '@/lib/license/features'
import { emailProblem } from '@/lib/emailChange'
import { friendlyAuthError } from '@/lib/passwordReset'
import { emailChangeReady, requestEmailChange, requestPasswordReset, signedInEmail } from '@/services/live/liveApi'
import { usePermissions } from '@/hooks/useScopedData'
import { useDataStore } from '@/store/dataStore'

const date = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('es-MX', { dateStyle: 'long' }) : '—')

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-border py-2.5 last:border-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-sm font-medium sm:text-right">{children === 0 ? 0 : children || '—'}</dd>
    </div>
  )
}

/** "Ajustes de cuenta": who you are, your company's details, and changing your own e-mail or password. */
export function AccountPage() {
  const live = useDataStore((s) => s.mode === 'live')
  const user = useDataStore((s) => s.currentUser)
  const company = useDataStore((s) => s.company)
  const branches = useDataStore((s) => s.branches.length)
  const active = useDataStore((s) => s.employees.filter((e) => e.status === 'active').length)
  const { can } = usePermissions()

  // The address the account really signs in with (the profile copy can lag behind).
  const [email, setEmail] = useState(user.email)
  const [ready, setReady] = useState<boolean | null>(null)
  useEffect(() => {
    if (!live) return
    let gone = false
    void signedInEmail().then((e) => !gone && e && setEmail(e), () => undefined)
    void emailChangeReady().then((r) => !gone && setReady(r), () => !gone && setReady(false))
    return () => {
      gone = true
    }
  }, [live, user.email])

  const [open, setOpen] = useState<'email' | 'password' | null>(null)
  const [newEmail, setNewEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState<{ kind: 'email' | 'password'; to: string } | null>(null)

  const show = (which: 'email' | 'password') => {
    setOpen(open === which ? null : which)
    setError('')
    setSent(null)
    setNewEmail('')
    setPassword('')
  }

  const sendPassword = async () => {
    setError('')
    setBusy(true)
    try {
      await requestPasswordReset(email)
      setSent({ kind: 'password', to: email })
      setOpen(null)
    } catch (err) {
      setError(friendlyAuthError(err instanceof Error ? err.message : 'No se pudo enviar el correo.'))
    } finally {
      setBusy(false)
    }
  }

  const sendEmail = async (e: FormEvent) => {
    e.preventDefault()
    const problem = emailProblem(newEmail, email) ?? (password ? null : 'Escribe tu contraseña actual.')
    if (problem) {
      setError(problem)
      return
    }
    setError('')
    setBusy(true)
    try {
      await requestEmailChange(newEmail, password)
      setSent({ kind: 'email', to: newEmail.trim().toLowerCase() })
      setOpen(null)
      setPassword('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo pedir el cambio.')
    } finally {
      setBusy(false)
    }
  }

  const sub = company.subscription
  const status = STATUS_BADGE[sub.status]
  const zone = MX_TIMEZONES.find((z) => z.value === company.timezone)?.label ?? company.timezone
  const seesCompany = can('settings.view')

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Ajustes de cuenta" description="Tus datos de acceso y los de tu empresa." />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <UserRound className="h-4 w-4 text-primary" />
            Mi acceso
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl>
            <Row label="Nombre">{user.name}</Row>
            <Row label="Correo para entrar">
              <span className="break-all">{email}</span>
            </Row>
            <Row label="Tipo de cuenta">{ROLES[user.role].label}</Row>
          </dl>

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button size="lg" variant="outline" onClick={() => show('email')}>
              <Mail className="h-4 w-4" /> Cambiar correo
            </Button>
            <Button size="lg" variant="outline" onClick={() => show('password')}>
              <KeyRound className="h-4 w-4" /> Cambiar contraseña
            </Button>
          </div>

          {!live && open ? (
            <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">
              En la demostración no se envían correos. Entra con la cuenta de tu empresa para cambiarlo.
            </p>
          ) : null}

          {live && open === 'password' ? (
            <div className="space-y-3 rounded-xl border border-border p-4">
              <p className="text-sm">
                Te enviamos un correo a <strong className="break-all">{email}</strong> con un enlace para elegir tu contraseña
                nueva.
              </p>
              <Button size="lg" onClick={() => void sendPassword()} disabled={busy}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Enviarme el correo
              </Button>
            </div>
          ) : null}

          {live && open === 'email' ? (
            ready === false ? (
              <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">
                Cambiar el correo todavía no está activado (falta la actualización 035 de la base de datos). Avisa a soporte.
              </p>
            ) : (
              <form onSubmit={sendEmail} className="space-y-3 rounded-xl border border-border p-4">
                <div className="space-y-1.5">
                  <Label htmlFor="new-email">Correo nuevo</Label>
                  <Input id="new-email" type="email" autoComplete="off" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="current-password">Tu contraseña actual</Label>
                  <Input
                    id="current-password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
                <Button type="submit" size="lg" disabled={busy || ready === null}>
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Enviar correos de confirmación
                </Button>
              </form>
            )
          ) : null}

          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}

          {sent ? (
            <div role="status" className="flex items-start gap-2.5 rounded-lg border border-success/30 bg-success/10 p-3 text-sm">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" />
              {sent.kind === 'password' ? (
                <p>
                  Enviado a <strong className="break-all">{sent.to}</strong>. Abre el enlace para elegir la contraseña nueva. Revisa
                  también la carpeta de spam.
                </p>
              ) : (
                <p>
                  Revisa <strong>los dos correos</strong>, el actual y <strong className="break-all">{sent.to}</strong>, y abre el
                  enlace de cada uno. Mientras no abras los dos, sigues entrando con el de siempre.
                </p>
              )}
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Building className="h-4 w-4 text-primary" />
            Mi empresa
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl>
            <Row label="Nombre">{company.name}</Row>
            {seesCompany ? (
              <>
                <Row label="Razón social">{company.legalName}</Row>
                <Row label="RFC">{company.rfc}</Row>
                <Row label="Giro">{company.industry}</Row>
                <Row label="Zona horaria">{zone}</Row>
                <Row label="Sucursales">{branches}</Row>
                <Row label="Empleados activos">{company.employeeLimit ? `${active} de ${company.employeeLimit}` : active}</Row>
                {company.portalCode ? <Row label="Código del portal de empleados">{company.portalCode}</Row> : null}
                <Row label="Plan">{PLAN_LABEL[sub.plan]}</Row>
                <Row label="Estado de la suscripción">
                  <Badge variant={status.variant}>{status.label}</Badge>
                </Row>
                <Row label={sub.status === 'trialing' ? 'La prueba termina' : 'Pagado hasta'}>
                  {date(sub.status === 'trialing' ? sub.trialEndsAt : sub.currentPeriodEnd)}
                </Row>
                <Row label="Cuenta creada">{date(company.createdAt)}</Row>
              </>
            ) : null}
          </dl>
          {can('settings.manage') ? (
            <Link to="/configuracion" className="text-sm font-semibold text-primary hover:underline">
              Editar datos de la empresa en Configuración
            </Link>
          ) : null}
        </CardContent>
      </Card>
    </div>
  )
}
