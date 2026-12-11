/** Minutes without touching the panel before the session is closed (the usual range in time-clock software is 5–30). */
export const IDLE_LIMIT_MS = 20 * 60_000
/** The person is asked "¿Sigues ahí?" this long before the session closes. */
export const IDLE_WARNING_MS = 60_000

export type IdleState = 'active' | 'warning' | 'expired'

/** Compared against the clock (not a countdown), so a computer that went to sleep also closes the session. */
export function idleState(now: number, lastActivity: number): IdleState {
  const idle = now - lastActivity
  if (idle >= IDLE_LIMIT_MS) return 'expired'
  if (idle >= IDLE_LIMIT_MS - IDLE_WARNING_MS) return 'warning'
  return 'active'
}

export function secondsLeft(now: number, lastActivity: number): number {
  return Math.max(0, Math.ceil((IDLE_LIMIT_MS - (now - lastActivity)) / 1000))
}
