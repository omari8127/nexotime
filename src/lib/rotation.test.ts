import { describe, expect, it } from 'vitest'
import { anchorFor, dayFor, mondayOf, packDays, unpackDays, weekIndex } from './rotation'
import type { Schedule, ScheduleDay, Weekday } from '@/types'

const WEEK: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
const week = (entry: string, exit: string): ScheduleDay[] => WEEK.map((weekday) => ({ weekday, enabled: weekday !== 'sun', entry, exit }))

// 2026-09-07 is a Monday.
const rotating: Schedule = {
  id: 's', companyId: 'c', name: 'Rotativo', color: '#000', weeklyTargetHours: 48,
  days: week('06:00', '14:00'),
  rotation: { anchor: '2026-09-07', weeks: [week('14:00', '22:00'), week('22:00', '06:00')] },
}

describe('rotating schedules', () => {
  it('takes turns week after week, starting over', () => {
    const entries = ['2026-09-07', '2026-09-14', '2026-09-21', '2026-09-28'].map((d) => dayFor(rotating, d)!.entry)
    expect(entries).toEqual(['06:00', '14:00', '22:00', '06:00'])
  })

  it('changes on Monday, not on Sunday', () => {
    expect(weekIndex(rotating, '2026-09-13')).toBe(0)
    expect(weekIndex(rotating, '2026-09-14')).toBe(1)
    expect(dayFor(rotating, '2026-09-13')!.weekday).toBe('sun')
  })

  it('also works for dates before the rotation started, and across the year', () => {
    expect(weekIndex(rotating, '2026-09-06')).toBe(2)
    expect(weekIndex(rotating, '2027-01-04')).toBe(17 % 3)
  })

  it('leaves a plain schedule as it was', () => {
    const plain: Schedule = { ...rotating, rotation: undefined }
    expect(dayFor(plain, '2026-09-21')!.entry).toBe('06:00')
    expect(packDays(plain.days)).toBe(plain.days)
    expect(unpackDays(plain.days)).toEqual({ days: plain.days })
  })

  it('knows which Monday started week 1 from the week that is running now', () => {
    expect(mondayOf('2026-09-10')).toBe('2026-09-07')
    expect(anchorFor('2026-09-10', 1)).toBe('2026-09-07')
    expect(anchorFor('2026-09-10', 3)).toBe('2026-08-24')
    expect(weekIndex({ ...rotating, rotation: { ...rotating.rotation!, anchor: anchorFor('2026-09-10', 3) } }, '2026-09-10')).toBe(2)
  })

  it('survives being saved and read back, with the night shift first for the database', () => {
    const stored = packDays(rotating.days, rotating.rotation)
    expect(stored).toHaveLength(21)
    expect(stored.find((d) => d.weekday === 'mon')!.exit).toBe('06:00')
    expect(unpackDays(JSON.parse(JSON.stringify(stored)))).toEqual({ days: rotating.days, rotation: rotating.rotation })
  })
})
