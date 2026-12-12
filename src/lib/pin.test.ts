import { describe, expect, it } from 'vitest'
import { pinProblem } from '@/lib/pin'

describe('pinProblem', () => {
  it('rechaza lo que no son 4 números', () => {
    for (const p of ['', '123', '12345', 'abcd', '12 4']) expect(pinProblem(p, 'E-001')).toMatch(/4 números/)
  })
  it('rechaza PIN fáciles de adivinar', () => {
    for (const p of ['0000', '1111', '9999', '1234', '4321', '0123', '6789', '9876', '2580', '1212'])
      expect(pinProblem(p, 'E-100')).toMatch(/fácil de adivinar/)
  })
  it('rechaza el número de empleado y el PIN que ya tenía', () => {
    expect(pinProblem('0007', 'EMP-007')).toMatch(/número de empleado/)
    expect(pinProblem('4821', 'EMP-007', '4821')).toMatch(/distinto/)
  })
  it('acepta uno razonable', () => {
    expect(pinProblem('4829', 'EMP-007', '3141')).toBeNull()
    expect(pinProblem('7302', '12')).toBeNull()
  })
})
