/**
 * Rotating shifts: a schedule can hold several weeks that take turns (week 1, week 2, … and back to
 * week 1). `days` is week 1; the others live in `rotation.weeks`. Everything that needs "what was this
 * person supposed to do on this date" goes through `dayFor`.
 */
import type { Schedule, ScheduleDay, ScheduleRotation, Weekday } from '@/types'

const DAY_MS = 86_400_000
const BY_JS_DAY: Weekday[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

// Plain calendar arithmetic in UTC, so no daylight-saving change can move a date.
const dayNumber = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / DAY_MS
const toISO = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10)
const jsDay = (iso: string) => new Date(dayNumber(iso) * DAY_MS).getUTCDay()

export const mondayOf = (iso: string) => toISO(dayNumber(iso) - ((jsDay(iso) + 6) % 7))

export const weekCount = (schedule: Schedule) => 1 + (schedule.rotation?.weeks.length ?? 0)

/** Which of the schedule's weeks (0-based) applies on that date. */
export function weekIndex(schedule: Schedule, date: string): number {
  const count = weekCount(schedule)
  if (count === 1) return 0
  const passed = Math.round((dayNumber(mondayOf(date)) - dayNumber(mondayOf(schedule.rotation!.anchor))) / 7)
  return ((passed % count) + count) % count
}

/** The seven days of the week that contains `date`. */
export function weekDays(schedule: Schedule, date: string): ScheduleDay[] {
  const index = weekIndex(schedule, date)
  return index === 0 ? schedule.days : schedule.rotation!.weeks[index - 1]
}

export function dayFor(schedule: Schedule, date: string): ScheduleDay | undefined {
  const weekday = BY_JS_DAY[jsDay(date)]
  return weekDays(schedule, date).find((d) => d.weekday === weekday)
}

/** The Monday week 1 started on, given that the week of `today` is number `currentWeek` (1-based). */
export const anchorFor = (today: string, currentWeek: number) => toISO(dayNumber(mondayOf(today)) - 7 * (currentWeek - 1))

/* ---------------------------------- storage --------------------------------- */

type StoredDay = ScheduleDay & { week?: number; anchor?: string }

const isNight = (d: ScheduleDay) => d.enabled && d.exit < d.entry

/**
 * All the weeks in the one `days` column of the database, each entry saying which week it is.
 * The function that receives phone punches reads the first entry it finds for a weekday to know whether
 * that day can be a night shift, so night entries go first, the latest exit before the others.
 */
export function packDays(days: ScheduleDay[], rotation?: ScheduleRotation): StoredDay[] {
  if (!rotation?.weeks.length) return days
  return [days, ...rotation.weeks]
    .flatMap((week, i) => week.map((d): StoredDay => ({ ...d, week: i + 1, anchor: rotation.anchor })))
    .sort((a, b) => Number(isNight(b)) - Number(isNight(a)) || (isNight(a) && isNight(b) ? b.exit.localeCompare(a.exit) : 0))
}

export function unpackDays(stored: StoredDay[]): { days: ScheduleDay[]; rotation?: ScheduleRotation } {
  const count = Math.max(1, ...stored.map((d) => d.week ?? 1))
  if (count === 1) return { days: stored }
  const order = [...BY_JS_DAY.slice(1), BY_JS_DAY[0]]
  const week = (n: number): ScheduleDay[] =>
    stored
      .filter((d) => (d.week ?? 1) === n)
      .map(({ week: _week, anchor: _anchor, ...day }) => day)
      .sort((a, b) => order.indexOf(a.weekday) - order.indexOf(b.weekday))
  return {
    days: week(1),
    rotation: {
      anchor: stored.find((d) => d.anchor)!.anchor!,
      weeks: Array.from({ length: count - 1 }, (_, i) => week(i + 2)),
    },
  }
}
