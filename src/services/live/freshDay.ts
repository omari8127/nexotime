/**
 * With more than one device (two clocks, or a clock and a phone) the data on screen can be a few
 * minutes old. Before the reloj judges a movement, it asks the server for that person's last days.
 */
import { fetchEmployeeDays } from './liveApi'
import { readQueue } from './syncQueue'
import type { AttendanceRecord } from '@/types'

/** Longer than this and the person is left waiting: carry on with what this device already knows. */
const WAIT_MS = 2500

/**
 * Lays the server's days over the ones on screen, and on top the writes still waiting to be sent.
 * Nothing is ever removed: a movement being uploaded right now must not vanish from this device.
 */
export function withFreshDays(current: AttendanceRecord[], fresh: AttendanceRecord[], waiting: AttendanceRecord[]): AttendanceRecord[] {
  const key = (r: AttendanceRecord) => `${r.employeeId}|${r.date}`
  const newer = new Map<string, AttendanceRecord>()
  for (const record of fresh) newer.set(key(record), record)
  for (const record of waiting) newer.set(key(record), record)

  const merged = current.map((record) => {
    const next = newer.get(key(record))
    if (!next) return record
    newer.delete(key(record))
    return next
  })
  return [...newer.values(), ...merged]
}

const waitingRecords = () => readQueue().flatMap((item) => (item.kind === 'attendance' ? [item.payload] : []))

/** The records to use from now on, or null when the server did not answer in time. */
export async function fetchFreshAttendance(
  companyId: string,
  employeeId: string,
  since: string,
  current: () => AttendanceRecord[],
): Promise<AttendanceRecord[] | null> {
  // Read the queue before AND after: a write that finishes uploading while we ask is in neither otherwise.
  const before = waitingRecords()
  const fresh = await Promise.race([
    fetchEmployeeDays(companyId, employeeId, since).catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), WAIT_MS)),
  ])
  if (!fresh) return null
  const waiting = [...before, ...waitingRecords()].filter((r) => r.companyId === companyId && r.employeeId === employeeId)
  return withFreshDays(current(), fresh, waiting)
}
