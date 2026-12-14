import { describe, expect, it } from 'vitest'
import {
  canRegisterPunch,
  describeStatus,
  detectNextPunch,
  getRecordFlags,
  recomputeRecord,
  scheduledMinutesForDay,
  validatePunchSequence,
} from '@/lib/attendance'
import { applyDayEdit, dayTimesOf } from '@/lib/dayEdit'
import { buildPortalPunch } from '@/lib/portalPunch'
import { inShiftOrder, punchDate, workDateFor } from '@/lib/shift'
import type { AttendanceRecord, AttendanceSettings, Punch, PunchType, Schedule, ScheduleDay, Weekday } from '@/types'

const settings: AttendanceSettings = {
  entryToleranceMinutes: 10,
  absenceThresholdMinutes: 120,
  allowEarlyLeave: false,
  trackLunch: true,
  allowMultipleEntries: false,
  overtimeThresholdMinutes: 15,
  roundingMinutes: 1,
}

const WEEK: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']

function scheduleOf(day: Partial<ScheduleDay>): Schedule {
  return {
    id: 's', companyId: 'c', name: 'Turno', weeklyTargetHours: 48, color: '#000',
    days: WEEK.map((weekday) => ({
      weekday, enabled: weekday !== 'sun', entry: '09:00', lunchOut: '14:00', lunchIn: '15:00', exit: '18:00', ...day,
    })),
  }
}

/** 10 pm to 6 am, lunch 2 to 2:30, Monday to Saturday. */
const night = scheduleOf({ entry: '22:00', lunchOut: '02:00', lunchIn: '02:30', exit: '06:00' })
const day = scheduleOf({})
const evening = scheduleOf({ entry: '14:00', lunchOut: undefined, lunchIn: undefined, exit: '22:00' })

const SAT = '2026-12-05'
const SUN = '2026-12-06'
const MON = '2026-12-07'
const TUE = '2026-12-08'
const TYPES: PunchType[] = ['entry', 'lunch_out', 'lunch_in', 'exit']

const punchesOf = (times: string[]): Punch[] =>
  times.flatMap((time, i) => (time ? [{ type: TYPES[i], time, method: 'face' as const }] : []))

const record = (date: string, times: string[], schedule: Schedule, today = date) =>
  recomputeRecord(
    { id: 'r', companyId: 'c', branchId: 'b', employeeId: 'e', date, scheduleId: 's', punches: punchesOf(times),
      status: 'present', workedMinutes: 0, scheduledMinutes: 0, lateMinutes: 0, overtimeMinutes: 0, missingMinutes: 0 } as AttendanceRecord,
    schedule, settings, today,
  )

describe('a qué día pertenece una checada', () => {
  const at = (today: string, now: string, records: AttendanceRecord[], schedule: Schedule) =>
    workDateFor({ today, now, records, schedule })

  it('turno nocturno: lo de la madrugada va al día en que empezó', () => {
    const open = [record(MON, ['22:00'], night)]
    expect(at(TUE, '02:00', open, night)).toBe(MON)
    expect(at(TUE, '06:05', open, night)).toBe(MON)
    expect(at(TUE, '09:59', open, night)).toBe(MON)
  })

  it('turno nocturno: pasadas 4 horas de la salida ya es otro día', () => {
    expect(at(TUE, '10:01', [record(MON, ['22:00'], night)], night)).toBe(TUE)
    expect(at(TUE, '21:55', [record(MON, ['22:00', '', '', '06:00'], night)], night)).toBe(TUE)
  })

  it('turno nocturno: llegar después de medianoche cuenta para el turno de ayer', () => {
    expect(at(TUE, '00:40', [], night)).toBe(MON)
    expect(at(MON, '00:40', [], night)).toBe(MON) // el domingo no se trabaja
  })

  it('turno de día: lo normal es hoy', () => {
    expect(at(TUE, '08:55', [record(MON, ['09:00'], day)], day)).toBe(TUE)
    expect(at(TUE, '08:55', [], day)).toBe(TUE)
    expect(at(TUE, '00:30', [], day)).toBe(TUE)
  })

  it('turno de tarde que se alargó: la salida de madrugada cierra ayer', () => {
    expect(at(TUE, '00:30', [record(MON, ['14:00'], evening)], evening)).toBe(MON)
  })

  it('quien olvidó su salida y llega a trabajar no cierra el día anterior', () => {
    expect(at(TUE, '08:50', [record(MON, ['14:00'], evening)], evening)).toBe(TUE)
    const early = scheduleOf({ entry: '05:00', exit: '13:00', lunchOut: undefined, lunchIn: undefined })
    expect(at(TUE, '04:45', [record(MON, ['13:30'], early)], early)).toBe(TUE)
  })

  it('si hoy ya tiene checadas, se queda en hoy', () => {
    expect(at(TUE, '02:00', [record(MON, ['22:00'], night), record(TUE, ['00:10'], night)], night)).toBe(TUE)
  })
})

describe('horas de un turno nocturno', () => {
  it('programa 7.5 horas', () => {
    expect(scheduledMinutesForDay(night.days[0])).toBe(450)
  })

  it('una noche completa y puntual es Presente, sin retardo ni salida anticipada', () => {
    const r = record(MON, ['21:58', '02:00', '02:30', '06:00'], night, TUE)
    expect(r.workedMinutes).toBe(452)
    expect(r.lateMinutes).toBe(0)
    expect(r.status).toBe('present')
    expect(describeStatus(r, night, settings, TUE).label).toBe('Presente')
    expect(getRecordFlags(r, night, settings, TUE)).toMatchObject({ earlyLeaveMinutes: 0, lunchExcessMinutes: 0, lunchMinutes: 30 })
  })

  it('llegar tarde antes y después de medianoche', () => {
    expect(record(MON, ['22:30'], night).lateMinutes).toBe(30)
    expect(record(MON, ['00:30'], night).lateMinutes).toBe(150)
    expect(describeStatus(record(MON, ['00:30'], night), night, settings, MON).label).toBe('Retardo')
  })

  it('salir antes, comer de más y quedarse extra', () => {
    expect(describeStatus(record(MON, ['22:00', '02:00', '02:30', '04:00'], night), night, settings).label).toBe('Salida anticipada')
    expect(describeStatus(record(MON, ['22:00', '02:00', '03:30', '06:00'], night), night, settings).label).toBe('Comida excedida')
    const extra = record(MON, ['22:00', '02:00', '02:30', '08:00'], night, TUE)
    expect(extra.overtimeMinutes).toBe(120)
  })

  it('llegar a otra hora del día es Fuera de horario', () => {
    expect(describeStatus(record(MON, ['15:00'], night), night, settings, MON).label).toBe('Fuera de horario')
  })
})

describe('salida olvidada', () => {
  it('deja de verse como Presente al día siguiente', () => {
    const r = record(MON, ['09:00'], day)
    expect(describeStatus(r, day, settings, MON).label).toBe('Presente')
    expect(describeStatus(r, day, settings, TUE).label).toBe('Sin salida')
  })

  it('a un turno nocturno se le da un día más', () => {
    const r = record(MON, ['22:00'], night)
    expect(describeStatus(r, night, settings, TUE).label).toBe('Presente')
    expect(describeStatus(r, night, settings, '2026-12-09').label).toBe('Sin salida')
    expect(getRecordFlags(r, night, settings, TUE).missingExit).toBe(false)
  })
})

describe('orden y reglas', () => {
  it('ordena como sucedió y sabe qué sigue', () => {
    const punches = punchesOf(['22:00', '02:00', '02:30', '06:00'])
    expect(inShiftOrder([...punches].reverse()).map((p) => p.type)).toEqual(TYPES)
    expect(detectNextPunch(punchesOf(['22:00', '02:00']), true)?.type).toBe('lunch_in')
  })

  it('evita el doble registro también al cruzar la medianoche', () => {
    const gap = (now: string) => canRegisterPunch(punchesOf(['23:59']), 'exit', settings, { minutes: 2, now })
    expect(gap('00:00')).toMatch(/Espera 1 minuto/)
    expect(gap('00:05')).toBeNull()
  })

  it('en horario de día, una salida antes de la entrada sigue siendo error', () => {
    expect(validatePunchSequence(punchesOf(['09:00', '', '', '08:00']))).toMatch(/antes de la entrada/)
    const edit = applyDayEdit([], { ...dayTimesOf([]), entry: '09:00', exit: '01:00' }, day.days[0])
    expect(edit).toHaveProperty('error')
  })

  it('RH puede capturar una noche completa, y más de 16 horas se rechaza', () => {
    const times = { entry: '22:00', lunch_out: '02:00', lunch_in: '02:30', exit: '06:00' }
    const ok = applyDayEdit([], times, night.days[0])
    expect(ok).not.toHaveProperty('error')
    if (!('error' in ok)) expect(ok.punches.map((p) => p.type)).toEqual(TYPES)
    expect(applyDayEdit([], { ...times, lunch_out: null, lunch_in: null, exit: '15:00' }, night.days[0])).toHaveProperty('error')
  })

  it('sabe en qué fecha real pasó cada movimiento', () => {
    const r = record(MON, ['22:00', '', '', '06:00'], night, TUE)
    expect(r.punches.map((p) => punchDate(r, p, night.days[0]))).toEqual([MON, TUE])
    const late = record(MON, ['00:30', '', '', '06:00'], night, TUE)
    expect(late.punches.map((p) => punchDate(late, p, night.days[0]))).toEqual([TUE, TUE])
  })

  it('el celular cierra la noche en el registro de ayer', () => {
    const existing = record(SAT, ['22:00'], night)
    const saved = buildPortalPunch({
      existing, employee: { id: 'e', companyId: 'c', branchId: 'b' }, schedule: night, settings,
      punch: { type: 'exit', time: '06:00', method: 'app' }, today: SAT,
    })
    expect(saved.date).toBe(SAT)
    expect(saved.workedMinutes).toBe(480)
    expect(SUN > saved.date).toBe(true)
  })
})
