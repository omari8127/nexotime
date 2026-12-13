import { describe, expect, it } from 'vitest'
import { freeSlots, isLimitError, limitMessage } from '@/lib/employeeLimit'

const staff = (active: number, inactive = 0) => [
  ...Array.from({ length: active }, () => ({ status: 'active' as const })),
  ...Array.from({ length: inactive }, () => ({ status: 'inactive' as const })),
]

describe('límite de empleados', () => {
  it('sin límite no hay tope', () => {
    expect(freeSlots(null, staff(500))).toBeNull()
    expect(freeSlots(undefined, staff(3))).toBeNull()
  })

  it('solo cuentan los activos y nunca baja de cero', () => {
    expect(freeSlots(4, staff(3, 10))).toBe(1)
    expect(freeSlots(4, staff(4))).toBe(0)
    expect(freeSlots(4, staff(9))).toBe(0)
  })

  it('reconoce el rechazo del servidor', () => {
    expect(isLimitError(new Error(limitMessage(20)))).toBe(true)
    expect(isLimitError(new Error('Sin conexión'))).toBe(false)
  })
})
