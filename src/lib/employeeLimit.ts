/**
 * How many employees the company paid for (companies.employee_limit, migration 027). The database is what
 * enforces it; this lets the screens say so before trying, instead of showing an employee that will not save.
 */
import type { Employee } from '@/types'

const active = (employees: Pick<Employee, 'status'>[]) => employees.filter((e) => e.status === 'active').length

/** Free places left, or null when the company has no limit. */
export function freeSlots(limit: number | null | undefined, employees: Pick<Employee, 'status'>[]): number | null {
  return limit ? Math.max(0, limit - active(employees)) : null
}

export function limitMessage(limit: number): string {
  return `Tu plan permite hasta ${limit} empleados activos. Para registrar más, habla con tu proveedor.`
}

/** The server refused because of the limit (a supervisor may not see everyone, or two people added at once). */
export function isLimitError(error: unknown): boolean {
  return error instanceof Error && error.message.startsWith('Tu plan permite hasta')
}
