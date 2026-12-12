/** The same rules as the database (migration 022, pin_problem): what makes a PIN too easy to guess. */
const COMMON = new Set(['1212', '2121', '1122', '2211', '1313', '2580', '0852', '1357', '2468', '1004'])

/** Why this PIN will not do (in Spanish, for the person), or null when it is fine. */
export function pinProblem(pin: string, employeeNumber: string, current?: string): string | null {
  if (!/^\d{4}$/.test(pin)) return 'El PIN debe tener exactamente 4 números.'
  if (current !== undefined && pin === current) return 'Elige un PIN distinto al actual.'
  if (
    /^(\d)\1{3}$/.test(pin) ||
    '0123456789'.includes(pin) ||
    '9876543210'.includes(pin) ||
    COMMON.has(pin)
  ) {
    return 'Ese PIN es muy fácil de adivinar (como 1234 o 0000). Elige otro.'
  }
  const digits = employeeNumber.replace(/\D/g, '')
  if (digits && digits.padStart(4, '0').slice(-4) === pin) return 'No uses tu número de empleado como PIN.'
  return null
}
