import { describe, expect, it } from 'vitest'
import { withFreshDays } from './freshDay'
import type { AttendanceRecord, PunchType } from '@/types'

const day = (employeeId: string, date: string, ...types: PunchType[]) =>
  ({ id: `${employeeId}-${date}`, employeeId, date, punches: types.map((type) => ({ type, time: '09:00', method: 'qr' })) }) as AttendanceRecord

const types = (records: AttendanceRecord[], employeeId: string, date: string) =>
  records.find((r) => r.employeeId === employeeId && r.date === date)?.punches.map((p) => p.type)

describe('the clock catching up before a movement', () => {
  it('sees an entry made on another device', () => {
    const merged = withFreshDays([day('b', '2026-09-10', 'entry')], [day('a', '2026-09-10', 'entry')], [])
    expect(types(merged, 'a', '2026-09-10')).toEqual(['entry'])
    expect(types(merged, 'b', '2026-09-10')).toEqual(['entry'])
  })

  it('takes the server day over an older one on screen', () => {
    const merged = withFreshDays([day('a', '2026-09-10', 'entry')], [day('a', '2026-09-10', 'entry', 'lunch_out')], [])
    expect(merged).toHaveLength(1)
    expect(types(merged, 'a', '2026-09-10')).toEqual(['entry', 'lunch_out'])
  })

  it('keeps a movement still waiting to be sent', () => {
    const local = day('a', '2026-09-10', 'entry', 'exit')
    const merged = withFreshDays([local], [day('a', '2026-09-10', 'entry')], [local])
    expect(types(merged, 'a', '2026-09-10')).toEqual(['entry', 'exit'])
  })

  it('removes nothing when the server has no record yet', () => {
    const merged = withFreshDays([day('a', '2026-09-10', 'entry')], [], [])
    expect(types(merged, 'a', '2026-09-10')).toEqual(['entry'])
  })
})
