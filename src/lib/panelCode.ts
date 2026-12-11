import { isStaffRole } from '@/data/roles'
import type { RoleKey } from '@/types'

/**
 * The code that opens a company's panel. After signing in, anyone who works in the panel (owner, administrator,
 * RH, supervisor) types the 6 digits their authenticator app shows — every time the panel is entered, not once
 * per sign-in. Employees (their own phone screen) and the reloj checador account never open the panel.
 * The demo has no accounts, so it asks for nothing.
 */
export function requiresPanelCode(role: RoleKey, mode: 'demo' | 'live'): boolean {
  return mode === 'live' && isStaffRole(role)
}

/** Places outside the panel: reaching one of them closes the panel again, so the next entry asks for the code. */
const OUTSIDE_THE_PANEL = ['/bienvenida', '/clock', '/login', '/signup', '/recuperar', '/activar', '/empleado']

export function leavesThePanel(pathname: string): boolean {
  return OUTSIDE_THE_PANEL.some((p) => pathname === p || pathname.startsWith(p + '/'))
}

/** Only the digits, at most six (people paste "123 456"). */
export function cleanCode(input: string): string {
  return input.replace(/\D/g, '').slice(0, 6)
}

export function isCompleteCode(input: string): boolean {
  return cleanCode(input).length === 6
}

/** Supabase's English texts for the second step, in words a business owner understands. */
export function friendlyCodeError(message: string): string {
  const m = message.toLowerCase()
  if (m.includes('session')) return 'Tu sesión venció. Cierra sesión y vuelve a entrar.'
  if (m.includes('totp') || m.includes('invalid') || m.includes('code')) {
    return 'Código incorrecto o vencido. Escribe el que muestra tu app en este momento.'
  }
  if (m.includes('rate limit') || m.includes('too many') || m.includes('security purposes')) {
    return 'Demasiados intentos. Espera un minuto e inténtalo otra vez.'
  }
  if (m.includes('failed to fetch') || m.includes('network')) {
    return 'Sin conexión. El panel necesita Internet para verificar el código.'
  }
  return message
}
