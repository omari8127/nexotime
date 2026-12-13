import { evaluateSubscription } from '@/lib/subscription'
import type { SubscriptionPlan, SubscriptionStatus } from '@/types'

/** One row of the platform owner's list (public.platform_list_companies). */
export interface PlatformCompany {
  id: string
  name: string
  created_at: string
  plan: SubscriptionPlan
  subscription_status: SubscriptionStatus
  trial_ends_at: string
  current_period_end: string | null
  owner_name: string | null
  owner_email: string | null
  active_employees: number
  /** Null or absent: no limit (absent before migration 027). */
  employee_limit?: number | null
  last_login_at: string | null
  total_paid: number
  last_payment_at: string | null
}

export type CompanyState = 'active' | 'trial' | 'overdue' | 'blocked' | 'suspended'

export const STATE_LABEL: Record<CompanyState, string> = {
  active: 'Activa',
  trial: 'En prueba',
  overdue: 'Vencida (en gracia)',
  blocked: 'Bloqueada por vencimiento',
  suspended: 'Suspendida',
}

/** What the company actually experiences today, with the same rule that blocks its screens. */
export function companyState(c: PlatformCompany, now: number = Date.now()): CompanyState {
  if (c.subscription_status === 'canceled') return 'suspended'
  const { allowed } = evaluateSubscription(
    {
      plan: c.plan,
      status: c.subscription_status,
      trialEndsAt: c.trial_ends_at,
      currentPeriodEnd: c.current_period_end,
    },
    now,
  )
  if (!allowed) return 'blocked'
  if (c.subscription_status === 'trialing') return 'trial'
  const end = expiryOf(c)
  return end && Date.parse(end) < now ? 'overdue' : 'active'
}

export function expiryOf(c: PlatformCompany): string | null {
  return c.subscription_status === 'trialing' ? c.trial_ends_at : c.current_period_end
}

/** The word to type before deleting several companies at once. */
export const BULK_DELETE_WORD = 'ELIMINAR'

/** Companies with recorded payments are never part of a bulk delete: they are deleted one by one, on purpose. */
export function splitForDelete(companies: PlatformCompany[]): { deletable: PlatformCompany[]; withPayments: PlatformCompany[] } {
  return {
    deletable: companies.filter((c) => Number(c.total_paid) <= 0),
    withPayments: companies.filter((c) => Number(c.total_paid) > 0),
  }
}

/** What has to be typed to confirm: the company's own name, or the word for several. Case and spaces do not matter. */
export function deleteConfirmationFor(companies: PlatformCompany[]): string {
  return companies.length === 1 ? companies[0].name : BULK_DELETE_WORD
}

export function deleteConfirmed(typed: string, companies: PlatformCompany[]): boolean {
  if (companies.length === 0) return false
  return typed.trim().toLowerCase() === deleteConfirmationFor(companies).trim().toLowerCase()
}

const pad = (n: number) => String(n).padStart(2, '0')

/** yyyy-mm-dd of a moment, in this computer's time (what a date input shows). */
export function toDateInput(value: Date | string): string {
  const d = new Date(value)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** The chosen day counts completely: expiry is its last second. */
export function endOfDayIso(day: string): string {
  return new Date(`${day}T23:59:59`).toISOString()
}

export function inDays(days: number, now = new Date()): string {
  const d = new Date(now)
  d.setDate(d.getDate() + days)
  return toDateInput(d)
}

// Without 0/O, 1/l/I: the password is usually read out or copied by hand.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'

/** A temporary password for a new company's owner (they change it after the first sign-in). */
export function temporaryPassword(length = 12): string {
  const bytes = crypto.getRandomValues(new Uint32Array(length))
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('')
}

/** The message to send the client with their access. */
export function welcomeMessage(site: string, rfc: string, email: string, password: string): string {
  return [
    'Su cuenta de NEXOTIME está lista.',
    `Entre en: ${site}/login`,
    `Correo: ${email}`,
    ...(rfc ? [`O con el RFC de su empresa: ${rfc}`] : []),
    `Contraseña temporal: ${password}`,
    `Después de entrar, cámbiela en: ${site}/nueva-contrasena`,
  ].join('\n')
}
