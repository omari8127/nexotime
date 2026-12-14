/** Changing the account's e-mail: what the links in the two messages bring back, and the errors in plain words. */
export const EMAIL_LANDING_PATH = '/correo-confirmado'

/** 'half': one of the two links opened; 'done': the address changed; 'failed': expired or already used. */
export type EmailLanding = 'done' | 'half' | 'failed'

/** Null when the address has nothing to do with changing an e-mail. */
export function emailChangeLanding(pathname: string, hash: string, search = ''): EmailLanding | null {
  const onPage = pathname === EMAIL_LANDING_PATH
  const parts = `${search}&${hash}`
  // Without the allowed redirect address Supabase lands on the home page: recognised by the content.
  if (/[#&?]message=Confirmation(\+|%20)link(\+|%20)accepted/i.test(parts)) return 'half'
  if (/[#&?]type=email_change(&|$)/.test(parts)) return 'done'
  if (onPage && /[#&?]error(_code|_description)?=/.test(parts)) return 'failed'
  return onPage ? 'done' : null
}

export function emailProblem(next: string, current: string): string | null {
  const email = next.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return 'Escribe el correo nuevo completo.'
  if (email === current.trim().toLowerCase()) return 'Ese ya es tu correo actual.'
  return null
}

export function emailChangeError(message: string): string {
  const m = message.toLowerCase()
  if (m.includes('already been registered') || m.includes('already registered') || m.includes('email_exists')) {
    return 'Ese correo ya lo usa otra cuenta.'
  }
  if (m.includes('not authorized')) return 'El sistema todavía no puede enviar correos a esa dirección. Avisa a soporte.'
  if (m.includes('security purposes') || m.includes('rate limit') || m.includes('too many')) {
    return 'Ya se pidió un correo hace un momento. Espera un minuto e inténtalo otra vez.'
  }
  if (m.includes('invalid') && m.includes('email')) return 'Ese correo no es válido. Revísalo.'
  if (m.includes('error sending')) return 'No se pudo enviar el correo. Inténtalo más tarde o avisa a soporte.'
  if (m.includes('failed to fetch') || m.includes('network')) return 'Sin conexión. Revisa tu Internet e inténtalo otra vez.'
  return message
}
