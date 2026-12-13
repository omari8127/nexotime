/**
 * Data access for the platform owner's panel (/admin). It uses its OWN Supabase
 * client: the session is kept apart from any company's session on this computer
 * and ends when the tab is closed. Every function is checked again by the
 * database (migration 017); nothing here is trusted by itself.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { PlatformCompany } from '@/lib/platformAdmin'
import { adminStorage, clearRemembered, rememberedUntil, setRemembered } from '@/lib/adminRemember'
import type { SupportMessage, SupportThread } from '@/lib/support'
import type { SubscriptionPlan, SubscriptionStatus } from '@/types'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

let instance: SupabaseClient | null = null

function db(): SupabaseClient {
  if (!url || !anonKey) throw new Error('La conexión a la base de datos no está configurada en este entorno.')
  instance ??= createClient(url, anonKey, {
    auth: {
      storageKey: 'nexotime.admin.auth',
      // The tab's own storage, or the browser's lasting one while this computer is remembered (adminRemember).
      storage: adminStorage(window.localStorage, window.sessionStorage),
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  })
  return instance
}

function explain(message: string): string {
  const m = message.toLowerCase()
  if (m.includes('invalid login')) return 'Correo o contraseña incorrectos.'
  if (m.includes('platform_delete_company') && (m.includes('could not find') || m.includes('no matches'))) {
    return 'Falta preparar la base de datos: ejecute en Supabase el archivo supabase/migrations/020_eliminar_empresas.sql.'
  }
  if (m.includes('could not find the function') || m.includes('does not exist')) {
    return 'Falta preparar la base de datos: ejecute en Supabase el archivo SQL más reciente que se le entregó.'
  }
  if (m.includes('totp') || m.includes('mfa')) return 'Código incorrecto o vencido. Escriba el que muestra su app en este momento.'
  if (m.includes('known to be weak') || m.includes('pwned')) {
    return 'Esa contraseña es muy común o ya se filtró en Internet. Use otra.'
  }
  if (m.includes('already registered')) {
    return 'Ese correo ya tiene un acceso en NEXOTIME. Use otro correo, o borre ese usuario en Supabase → Authentication si no pertenece a ninguna empresa.'
  }
  if (m.includes('rate limit') || m.includes('security purposes')) return 'Demasiados intentos. Espere un minuto.'
  if (m.includes('failed to fetch') || m.includes('network')) return 'Sin conexión. Revise su Internet.'
  return message
}

async function call<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await db().rpc(fn, args)
  if (error) throw new Error(explain(error.message))
  return data as T
}

/** Where the owner is in the two-step sign-in. `null` = signed out. */
export type AdminSession =
  | { step: 'ready'; email: string }
  | { step: 'code'; email: string; factorId: string }
  | { step: 'enroll'; email: string; factorId: string; qr: string; secret: string }
  | null

async function readSession(): Promise<AdminSession> {
  const auth = db().auth
  const { data } = await auth.getSession()
  const email = data.session?.user.email
  if (!email) return null
  if (!(await call<boolean>('platform_member'))) {
    await auth.signOut()
    return null
  }
  const level = await auth.mfa.getAuthenticatorAssuranceLevel()
  if (level.error) throw new Error(explain(level.error.message))
  if (level.data.currentLevel === 'aal2') return { step: 'ready', email }

  const factors = await auth.mfa.listFactors()
  if (factors.error) throw new Error(explain(factors.error.message))
  const verified = factors.data.totp[0]
  if (verified) return { step: 'code', email, factorId: verified.id }

  // First time: link an authenticator app. Half-finished attempts are discarded first.
  for (const stale of factors.data.all) await auth.mfa.unenroll({ factorId: stale.id })
  const enrolled = await auth.mfa.enroll({ factorType: 'totp', issuer: 'NEXOTIME', friendlyName: `Panel ${Date.now()}` })
  if (enrolled.error) throw new Error(explain(enrolled.error.message))
  return { step: 'enroll', email, factorId: enrolled.data.id, qr: enrolled.data.totp.qr_code, secret: enrolled.data.totp.secret }
}

let reading: Promise<AdminSession> | null = null

export function adminSession(): Promise<AdminSession> {
  // One at a time: two parallel reads would try to link two authenticator codes.
  reading ??= readSession().finally(() => {
    reading = null
  })
  return reading
}

export async function adminSignIn(email: string, password: string): Promise<AdminSession> {
  const { error } = await db().auth.signInWithPassword({ email, password })
  if (error) throw new Error(explain(error.message))
  const session = await adminSession()
  if (!session) throw new Error('Esa cuenta no es de administrador de NEXOTIME.')
  return session
}

/** Until when this computer skips the code (epoch ms), or null when it asks for it every time. */
export function adminRememberedUntil(): number | null {
  try {
    return rememberedUntil(window.localStorage)
  } catch {
    return null
  }
}

/** emember: keep the session on this computer for 30 days, so the code is not asked again meanwhile. */
export async function adminVerifyCode(factorId: string, code: string, remember = false): Promise<AdminSession> {
  // Marked BEFORE verifying: the session that the code unlocks is saved the moment it is created.
  if (remember) setRemembered(window.localStorage)
  const { error } = await db().auth.mfa.challengeAndVerify({ factorId, code })
  if (error) {
    if (remember) clearRemembered(window.localStorage)
    throw new Error(explain(error.message))
  }
  return adminSession()
}

/** Signing out also forgets this computer: the next visit asks for the password and the code. */
export async function adminSignOut(): Promise<void> {
  clearRemembered(window.localStorage)
  await db().auth.signOut()
}

export const listCompanies = () => call<PlatformCompany[]>('platform_list_companies')

export interface NewCompany {
  companyName: string
  rfc: string
  ownerName: string
  email: string
  password: string
  plan: SubscriptionPlan
  status: Extract<SubscriptionStatus, 'trialing' | 'active'>
  until: string
  timezone: string
  /** Active employees they paid for; null: no limit. */
  employeeLimit: number | null
}

/** Access ids already created whose company step failed: a retry reuses them instead of asking
 *  Supabase for the same email again (which it would refuse). */
const pending = new Map<string, { userId: string; password: string }>()

/** Returns the password that actually works for the new access, and whether the RFC could be saved. */
export async function createCompany(input: NewCompany): Promise<{ password: string; rfcSaved: boolean; limitSaved: boolean }> {
  const email = input.email.trim().toLowerCase()
  let access = pending.get(email)
  if (!access) {
    // A throwaway client, so creating the client's access never replaces the owner's session.
    const isolated = createClient(url as string, anonKey as string, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'nexotime.admin.invite' },
    })
    const { data, error } = await isolated.auth.signUp({ email, password: input.password })
    if (error) throw new Error(explain(error.message))
    // With "Confirm email" on, Supabase answers an existing address with a look-alike user without identities.
    if (!data.user || data.user.identities?.length === 0) throw new Error(explain('already registered'))
    access = { userId: data.user.id, password: input.password }
    pending.set(email, access)
  }
  const companyId = await call<string>('platform_create_company', {
    p_user_id: access.userId,
    p_company_name: input.companyName,
    p_owner_name: input.ownerName,
    p_email: email,
    p_plan: input.plan,
    p_status: input.status,
    p_until: input.until,
    p_timezone: input.timezone,
  })
  pending.delete(email)
  // Separate step so that creating companies keeps working on a database without migration 024.
  let rfcSaved = true
  try {
    await call('platform_set_rfc', { p_company_id: companyId, p_rfc: input.rfc })
  } catch {
    rfcSaved = false
  }
  let limitSaved = true
  if (input.employeeLimit !== null) {
    try {
      await setEmployeeLimit(companyId, input.employeeLimit)
    } catch {
      limitSaved = false
    }
  }
  return { password: access.password, rfcSaved, limitSaved }
}

export const setEmployeeLimit = (companyId: string, limit: number | null) =>
  call<null>('platform_set_employee_limit', { p_company_id: companyId, p_limit: limit })

/** A new password for a company's owner (migration 030). Returns how they sign in, to pass it on. */
export const setOwnerPassword = (companyId: string, password: string) =>
  call<{ email: string; rfc: string | null }>('platform_set_owner_password', { p_company_id: companyId, p_password: password })

export const registerPayment = (input: {
  companyId: string
  amount: number
  months: number
  plan: SubscriptionPlan
  reference: string
}) =>
  call<string>('platform_register_payment', {
    p_company_id: input.companyId,
    p_amount: input.amount,
    p_months: input.months,
    p_plan: input.plan,
    p_reference: input.reference,
  })

export const setSubscription = (input: {
  companyId: string
  plan: SubscriptionPlan
  status: Extract<SubscriptionStatus, 'trialing' | 'active' | 'canceled'>
  until: string | null
}) =>
  call<null>('platform_set_subscription', {
    p_company_id: input.companyId,
    p_plan: input.plan,
    p_status: input.status,
    p_until: input.until,
  })

/** Deletes one company with all its data and its users. Irreversible; the database re-checks the name and
 *  refuses a company with payments unless `allowPaid` is set. */
export const deleteCompany = (input: { companyId: string; name: string; allowPaid?: boolean }) =>
  call<{ company: string; users: number; employees: number }>('platform_delete_company', {
    p_company_id: input.companyId,
    p_name: input.name,
    p_allow_paid: input.allowPaid ?? false,
  })

export const supportThreads =() => call<SupportThread[]>('platform_support_threads')
export const supportThread = (userId: string) => call<SupportMessage[]>('platform_support_thread', { p_user_id: userId })
export const supportReply = (userId: string, body: string) =>
  call<null>('platform_support_reply', { p_user_id: userId, p_body: body })
