import { describe, expect, it } from 'vitest'
import { describeStatus, recomputeRecord } from '@/lib/attendance'
import type { AttendanceRecord, AttendanceSettings, Punch, Schedule } from '@/types'

const settings: AttendanceSettings = {
  entryToleranceMinutes: 10,
  absenceThresholdMinutes: 120,
  allowEarlyLeave: false,
  trackLunch: true,
  allowMultipleEntries: false,
  overtimeThresholdMinutes: 15,
  roundingMinutes: 1,
}

/** Monday to Friday, 9 to 6, lunch 14 to 15. */
const schedule: Schedule = {
  id: 's', companyId: 'c', name: 'General', weeklyTargetHours: 40, color: '#000',
  days: (['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const).map((weekday) => ({
    weekday, enabled: weekday !== 'sat' && weekday !== 'sun', entry: '09:00', lunchOut: '14:00', lunchIn: '15:00', exit: '18:00',
  })),
}

const TYPES = ['entry', 'lunch_out', 'lunch_in', 'exit'] as const

/** The label the screen shows for a day with those hours ('' = not registered). */
function shown(date: string, times: string[], today = '2026-12-31', sched = schedule) {
  const punches: Punch[] = times.flatMap((time, i) => (time ? [{ type: TYPES[i], time, method: 'face' as const }] : []))
  const base = { id: 'r', companyId: 'c', branchId: 'b', employeeId: 'e', date, scheduleId: 's', punches, status: 'present',
    workedMinutes: 0, scheduledMinutes: 0, lateMinutes: 0, overtimeMinutes: 0, missingMinutes: 0 } as AttendanceRecord
  return describeStatus(recomputeRecord(base, sched, settings, today), sched, settings).label
}

const MONDAY = '2026-12-07'
const SUNDAY = '2026-12-13'

describe('cómo se llama cada día en pantalla', () => {
  it('a tiempo y completo es Presente; dentro de la tolerancia también', () => {
    expect(shown(MONDAY, ['09:00', '14:00', '15:00', '18:00'])).toBe('Presente')
    expect(shown(MONDAY, ['09:10', '14:00', '15:00', '18:05'])).toBe('Presente')
    expect(shown(MONDAY, ['08:30'], MONDAY)).toBe('Presente')
  })

  it('llegar tarde es Retardo', () => {
    expect(shown(MONDAY, ['09:25', '14:00', '15:00', '18:00'])).toBe('Retardo')
    expect(shown(MONDAY, ['11:00'], MONDAY)).toBe('Retardo')
  })

  it('una entrada cuando la jornada ya acabó, o muchas horas antes, nunca sale en verde', () => {
    expect(shown(MONDAY, ['22:25'], MONDAY)).toBe('Fuera de horario')
    expect(shown(MONDAY, ['00:25'], MONDAY)).toBe('Fuera de horario')
    expect(shown(MONDAY, ['05:59'], MONDAY)).toBe('Fuera de horario')
  })

  it('checar en un día de descanso se dice', () => {
    expect(shown(SUNDAY, ['22:25'], SUNDAY)).toBe('Trabajó en descanso')
  })

  it('irse antes o alargar la comida ya no se ve como Presente', () => {
    expect(shown(MONDAY, ['09:00', '14:00', '15:00', '15:30'])).toBe('Salida anticipada')
    expect(shown(MONDAY, ['09:00', '14:00', '15:40', '18:00'])).toBe('Comida excedida')
  })

  it('lo demás queda como estaba', () => {
    expect(shown(MONDAY, ['09:00'])).toBe('Incompleto')
    expect(shown(MONDAY, ['09:00', '14:00', '15:00', '20:00'])).toBe('Hora extra')
    expect(shown(MONDAY, [])).toBe('Falta')
    expect(shown(SUNDAY, [])).toBe('Descanso')
  })

  it('un turno que cruza la medianoche no se marca fuera de horario', () => {
    const night = { ...schedule, days: schedule.days.map((d) => ({ ...d, entry: '22:00', lunchOut: undefined, lunchIn: undefined, exit: '06:00' })) }
    expect(shown(MONDAY, ['21:55'], MONDAY, night)).toBe('Presente')
  })
})
