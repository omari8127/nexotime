import { describe, expect, it } from 'vitest'
import { historyChanges, type HistoryRow } from '@/lib/history'

const row = (old_data: HistoryRow['old_data'], new_data: HistoryRow['new_data']) => ({ old_data, new_data }) as HistoryRow

describe('historial de cambios en pantalla', () => {
  it('dice qué campo cambió, de qué a qué', () => {
    expect(historyChanges(row({ late_minutes: 30, note: null }, { late_minutes: 0, note: 'permiso' }))).toEqual([
      { field: 'Retardo (min)', before: '30', after: '0' },
      { field: 'Nota', before: '—', after: 'permiso' },
    ])
  })

  it('escribe las checadas como se leen y esconde los identificadores', () => {
    const added = row(null, { id: 'x', company_id: 'y', punches: [{ type: 'entry', time: '09:30' }, { type: 'exit', time: '18:00' }] })
    expect(historyChanges(added)).toEqual([{ field: 'Movimientos', before: '—', after: 'Entrada 09:30, Salida 18:00' }])
  })

  it('al borrar muestra lo que había, sin los campos vacíos', () => {
    expect(historyChanges(row({ full_name: 'Ana Ruiz', phone: null }, null))).toEqual([
      { field: 'Nombre completo', before: 'Ana Ruiz', after: '—' },
    ])
  })
})
