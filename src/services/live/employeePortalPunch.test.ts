import { describe, expect, it } from 'vitest'
import { employeeFromRow, employeeToRow } from '@/services/live/mappers'
import type { Employee } from '@/types'

const row = { id: 'e1', company_id: 'c1', branch_id: 'b1', first_name: 'Ana', last_name_paternal: 'Paz', full_name: 'Ana Paz' }

describe('permiso de checar desde el celular (portal_punch)', () => {
  it('sin la columna (antes de la migración 023) queda sin definir: se trata como permitido', () => {
    expect(employeeFromRow(row).portalPunch).toBeUndefined()
  })

  it('lee el permiso de la base de datos', () => {
    expect(employeeFromRow({ ...row, portal_punch: true }).portalPunch).toBe(true)
    expect(employeeFromRow({ ...row, portal_punch: false }).portalPunch).toBe(false)
  })

  it('al crear solo manda «sí»: sin el permiso se usa el valor de la base de datos (no) y no se rompe sin la migración', () => {
    const base = employeeFromRow(row) as Employee
    expect('portal_punch' in employeeToRow({ ...base, portalPunch: false })).toBe(false)
    expect('portal_punch' in employeeToRow({ ...base, portalPunch: undefined })).toBe(false)
    expect(employeeToRow({ ...base, portalPunch: true })).toMatchObject({ portal_punch: true })
  })
})
