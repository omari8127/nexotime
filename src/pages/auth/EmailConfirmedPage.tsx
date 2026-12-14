import { Link } from 'react-router-dom'
import { CheckCircle2, MailCheck, TriangleAlert } from 'lucide-react'
import { AuthShell } from '@/pages/auth/AuthShell'
import { Button } from '@/components/ui/button'
import { emailLanding } from '@/lib/supabaseClient'

const TEXT = {
  done: {
    title: 'Correo cambiado',
    body: 'Desde ahora entra con tu correo nuevo. Tu contraseña es la misma.',
    Icon: CheckCircle2,
    color: 'text-emerald-600',
  },
  half: {
    title: 'Falta un paso',
    body: 'Este enlace quedó confirmado. Ahora abre el que llegó a tu otro correo para terminar el cambio.',
    Icon: MailCheck,
    color: 'text-sky-700',
  },
  failed: {
    title: 'El enlace ya no sirve',
    body: 'Venció o ya se usó. Si tu correo no cambió, pídelo otra vez en Ajustes de cuenta.',
    Icon: TriangleAlert,
    color: 'text-amber-600',
  },
}

/** Where the links of the e-mail change land. It only informs: it never signs anyone in. */
export function EmailConfirmedPage() {
  const { title, body, Icon, color } = TEXT[emailLanding ?? 'done']
  return (
    <AuthShell title={title} description="Cambio de correo de tu cuenta.">
      <div className="space-y-4 text-sm text-slate-700">
        <div className="flex items-start gap-2.5">
          <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${color}`} />
          <p>{body}</p>
        </div>
        <Link to="/login">
          <Button size="lg" className="w-full">
            Ir a iniciar sesión
          </Button>
        </Link>
      </div>
    </AuthShell>
  )
}
