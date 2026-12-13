/**
 * How an employee names their company when they sign in: its RFC. Companies created before the RFC was required
 * may still lack it; for them the old portal code keeps working.
 */
import type { Company } from '@/types'

/** Upper case, without the spaces or hyphens people type. */
export function normalizeRfc(value: string): string {
  return value.toUpperCase().replace(/[\s-]/g, '')
}

/** Why an RFC is not acceptable (null when it is): 12 characters (companies) or 13 (people). */
export function rfcProblem(value: string): string | null {
  const rfc = normalizeRfc(value)
  if (!rfc) return 'Escribe el RFC de la empresa: tus empleados entran con él.'
  if (!/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(rfc)) return 'Ese RFC no tiene el formato correcto (12 o 13 caracteres).'
  return null
}

/** The RFC typed at the company sign-in. A company with none saved yet is not locked out. */
export function rfcMatches(companyRfc: string | null | undefined, typed: string): boolean {
  const saved = normalizeRfc(companyRfc ?? '')
  return !saved || saved === normalizeRfc(typed)
}

export function companyAccessId(company: Pick<Company, 'rfc' | 'portalCode'>): string {
  return normalizeRfc(company.rfc ?? '') || (company.portalCode ?? '')
}

/** The address that opens the employee sign-in with the company (and the person's number) already filled in. */
/** The secret link of one employee (migration 026): a random code that says nothing about them. */
export function secretLink(origin: string, code: string): string {
  return `${origin}/e/${encodeURIComponent(code)}`
}

export function portalLink(origin: string, company: Pick<Company, 'rfc' | 'portalCode'>, employeeNumber?: string): string | null {
  const id = companyAccessId(company)
  if (!id) return null
  const base = `${origin}/activar?modo=empleado&empresa=${encodeURIComponent(id)}`
  return employeeNumber ? `${base}&numero=${encodeURIComponent(employeeNumber)}` : base
}
