/**
 * One round of the reloj checador's background refresh. Everything it touches is passed in, so the rules that
 * protect the punches can be tested without a browser or a server. The screen is wired in hooks/useLiveRefresh.
 */
import { RECENT_DAYS, mergeRecent, planRefresh, type CompanyVersion, type RefreshMemory } from '@/lib/clockRefresh'
import { addDaysISO } from '@/lib/vacations'
import type { ClockPeople, LiveBundle } from '@/services/live/liveApi'
import type { AttendanceRecord } from '@/types'

export interface ClockDeps {
  today: () => string
  now: () => number
  version: (since: string) => Promise<CompanyVersion | null>
  /** The full load the app always did (it also saves the offline copy and signs out a disabled account). */
  full: () => Promise<LiveBundle | null>
  people: (companyId: string) => Promise<ClockPeople>
  recent: (companyId: string, since: string) => Promise<AttendanceRecord[]>
  onScreen: () => LiveBundle
  apply: (bundle: LiveBundle) => void
  saveOffline: (bundle: LiveBundle) => void
  /** Someone is in the middle of clocking in. */
  busy: () => boolean
}

export interface UpdateResult {
  memory: RefreshMemory | null
  /** Set when another tab signed in with a different account: the company now on screen. */
  switchedTo?: string
}

/** Throws when a download fails: nothing on screen or in the memory changes then. */
export async function updateClock(deps: ClockDeps, memory: RefreshMemory | null): Promise<UpdateResult> {
  const since = addDaysISO(deps.today(), -RECENT_DAYS)
  // The fingerprint is read BEFORE downloading: a change made in between is seen the next time.
  const version = await deps.version(since)
  const before = deps.onScreen()
  const plan = planRefresh(memory, version, before.company.id, deps.now())
  if (plan.kind === 'none') return { memory }

  // A punch made while downloading must not vanish from the screen, and nobody clocking in should feel the
  // reload: in both cases leave it for the next round.
  const notNow = () => deps.busy() || deps.onScreen().attendance !== before.attendance

  if (plan.kind === 'full') {
    const bundle = await deps.full()
    if (!bundle || notNow()) return { memory }
    deps.apply(bundle)
    return {
      memory: version ? { version, fullAt: deps.now() } : null,
      switchedTo: bundle.company.id !== before.company.id ? bundle.company.name : undefined,
    }
  }

  const [people, recent] = await Promise.all([
    plan.people ? deps.people(before.company.id) : null,
    plan.recent ? deps.recent(before.company.id, since) : null,
  ])
  if (!version || !memory || notNow()) return { memory }
  const current = deps.onScreen()
  const bundle: LiveBundle = {
    ...current,
    ...people,
    attendance: recent ? mergeRecent(current.attendance, recent, since) : current.attendance,
  }
  deps.apply(bundle)
  deps.saveOffline(bundle) // the offline start must see the news too
  return { memory: { version, fullAt: memory.fullAt } }
}
