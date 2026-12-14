/**
 * Shifts that do not fit inside one calendar day: night shifts (22:00 to 06:00) and day shifts that
 * run past midnight. A record belongs to the day the shift STARTED, and an hour earlier than the
 * entry happened the next day. Pure functions.
 */
import { toMinutes } from '@/lib/utils'
import type { AttendanceRecord, ClockTime, Punch, Schedule, ScheduleDay, Weekday } from '@/types'

export const DAY_MINUTES = 24 * 60
/** After the scheduled exit of a night shift, movements still belong to it for this long. */
export const NIGHT_EXIT_GRACE_MINUTES = 4 * 60
/** A day shift that ran late: until this hour, the exit still closes yesterday. */
const LATE_EXIT_UNTIL_MINUTES = 5 * 60
/** More than this between entry and exit is not one shift. */
export const MAX_SHIFT_MINUTES = 16 * 60
/** Today's shift is "about to start" this long before its entry. */
const NEXT_SHIFT_WINDOW_MINUTES = 3 * 60

const JS_WEEKDAY: Weekday[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

const dayOf = (schedule: Schedule | undefined, date: string) =>
  schedule?.days.find((d) => d.weekday === JS_WEEKDAY[new Date(`${date}T00:00:00`).getDay()])

export function previousDate(date: string): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}

/** Going forward from one hour to the other: 22:00 → 06:00 is 8 hours. */
export function minutesBetween(from: ClockTime, to: ClockTime): number {
  return (toMinutes(to) - toMinutes(from) + DAY_MINUTES) % DAY_MINUTES
}

/** A scheduled day whose exit is on the following calendar day. */
export function crossesMidnight(day: ScheduleDay | undefined): boolean {
  return !!day?.enabled && toMinutes(day.exit) < toMinutes(day.entry)
}

/** Some movement of the record happened after midnight. */
export function spansMidnight(punches: Punch[]): boolean {
  const entry = punches.find((p) => p.type === 'entry')
  return !!entry && punches.some((p) => p.time < entry.time)
}

/**
 * Whether hours earlier than the entry may be read as "the next day" when someone types or sends them.
 * Otherwise an exit before the entry is what it looks like: a mistake.
 */
export function allowsNextDay(punches: Punch[], day: ScheduleDay | undefined, existing: Punch[] = []): boolean {
  if (crossesMidnight(day) || spansMidnight(existing)) return true
  const entry = punches.find((p) => p.type === 'entry')
  // A day schedule: only an afternoon shift that ran into the small hours.
  if (!entry || toMinutes(entry.time) < 12 * 60) return false
  return punches.every((p) => p.time >= entry.time || toMinutes(p.time) < LATE_EXIT_UNTIL_MINUTES)
}

/** The calendar date on which a movement of a record really happened. */
export function punchDate(record: Pick<AttendanceRecord, 'date' | 'punches'>, punch: Punch, day: ScheduleDay | undefined): string {
  const entry = record.punches.find((p) => p.type === 'entry')
  if (!entry) return record.date
  const at = entryMinute(entry.time, day) + minutesBetween(entry.time, punch.time)
  if (at < DAY_MINUTES) return record.date
  const next = new Date(`${record.date}T00:00:00Z`)
  next.setUTCDate(next.getUTCDate() + 1)
  return next.toISOString().slice(0, 10)
}

/** The movements in the order they happened. */
export function inShiftOrder<T extends Pick<Punch, 'type' | 'time'>>(punches: T[]): T[] {
  const entry = punches.find((p) => p.type === 'entry')
  return [...punches].sort((a, b) =>
    entry ? minutesBetween(entry.time, a.time) - minutesBetween(entry.time, b.time) : a.time.localeCompare(b.time),
  )
}

/** The entry on the shift's own timeline: arriving after midnight to a night shift counts past 24:00. */
export function entryMinute(entry: ClockTime, day: ScheduleDay | undefined): number {
  const at = toMinutes(entry)
  return day && crossesMidnight(day) && at < toMinutes(day.exit) ? at + DAY_MINUTES : at
}

export function scheduledExitMinute(day: ScheduleDay): number {
  return toMinutes(day.exit) + (crossesMidnight(day) ? DAY_MINUTES : 0)
}

/**
 * The day a movement made now belongs to: today, or yesterday when it closes (or arrives very late
 * to) a shift that started then. `records` are this employee's.
 */
export function workDateFor(input: {
  today: string
  now: ClockTime
  records: Pick<AttendanceRecord, 'date' | 'punches'>[]
  schedule: Schedule | undefined
}): string {
  const { today, now, records, schedule } = input
  if (records.some((r) => r.date === today && r.punches.length > 0)) return today

  const yesterday = previousDate(today)
  const punches = records.find((r) => r.date === yesterday)?.punches ?? []
  const entry = punches.find((p) => p.type === 'entry')
  const open = !!entry && !punches.some((p) => p.type === 'exit')
  const day = dayOf(schedule, yesterday)
  const at = toMinutes(now)

  if (day && crossesMidnight(day)) {
    if (open && at <= toMinutes(day.exit) + NIGHT_EXIT_GRACE_MINUTES) return yesterday
    if (!entry && at < toMinutes(day.exit)) return yesterday
    return today
  }

  if (!entry || !open || at >= LATE_EXIT_UNTIL_MINUTES) return today
  if (at + DAY_MINUTES - toMinutes(entry.time) > MAX_SHIFT_MINUTES) return today
  const next = dayOf(schedule, today)
  const nextIsDue =
    next?.enabled && !crossesMidnight(next) && at >= toMinutes(next.entry) - NEXT_SHIFT_WINDOW_MINUTES
  return nextIsDue ? today : yesterday
}
