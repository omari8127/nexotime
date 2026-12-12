/**
 * The reloj checador's background refresh, without downloading the whole company each time: it asks the
 * database for two short fingerprints (migration 025) and fetches only what changed. Pure rules here.
 */

export interface CompanyVersion {
  company: string
  /** Company, branches, schedules, employees, devices, incidencias. */
  people: string
  /** The attendance of the last few days. */
  recent: string
}

/** What the clock last brought: the fingerprints seen BEFORE that download, and when the last full one was. */
export interface RefreshMemory {
  version: CompanyVersion
  fullAt: number
}

/** Days of attendance looked at again: what a clock needs to know about today and this week. */
export const RECENT_DAYS = 8
/** Even with nothing to report, everything is downloaded again once a day (a safety net). */
export const FULL_EVERY_MS = 24 * 3_600_000

export type RefreshPlan = { kind: 'full' } | { kind: 'partial'; people: boolean; recent: boolean } | { kind: 'none' }

export function planRefresh(
  memory: RefreshMemory | null,
  version: CompanyVersion | null,
  companyOnScreen: string,
  now: number,
): RefreshPlan {
  // No fingerprint (migration not run, an error, a signed-out or disabled account): do what the app always did.
  if (!version || !memory) return { kind: 'full' }
  if (version.company !== companyOnScreen || memory.version.company !== version.company) return { kind: 'full' }
  if (now - memory.fullAt >= FULL_EVERY_MS) return { kind: 'full' }
  const people = version.people !== memory.version.people
  const recent = version.recent !== memory.version.recent
  return people || recent ? { kind: 'partial', people, recent } : { kind: 'none' }
}

/** Replaces the days from `since` on with what the server has, and keeps the older ones already on screen. */
export function mergeRecent<T extends { date: string }>(current: T[], fresh: T[], since: string): T[] {
  return [...fresh, ...current.filter((r) => r.date < since)]
}
