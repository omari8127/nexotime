import { useEffect, useRef } from 'react'
import type { RefreshMemory } from '@/lib/clockRefresh'
import { getToday } from '@/lib/today'
import { updateClock } from '@/services/live/clockUpdate'
import { companyDataVersion, fetchClockPeople, fetchRecentAttendance, restoreSession, type LiveBundle } from '@/services/live/liveApi'
import { saveSnapshot } from '@/services/live/snapshot'
import { useDataStore } from '@/store/dataStore'
import { useSyncStore } from '@/store/syncStore'
import { toast } from '@/components/ui/toast'

/** A window "focus" fires for lots of harmless reasons on a tablet (fullscreen, keyboard, camera
 *  prompts). Checking each time was a visible stall, so: at most this often. */
const MIN_REFRESH_GAP_MS = 60_000
/** A clock left on for days must learn about new employees and changed PINs without anybody reloading it. */
const EVERY_MS = 5 * 60_000

/** What is on screen now, in the shape of a server load. */
function onScreen(): LiveBundle {
  const s = useDataStore.getState()
  return {
    company: s.company,
    branches: s.branches,
    schedules: s.schedules,
    users: s.users,
    employees: s.employees,
    devices: s.devices,
    attendance: s.attendance,
    audit: s.audit,
    incidencias: s.incidencias,
    corrections: s.corrections,
    payments: s.payments,
    payrollPeriods: s.payrollPeriods,
    currentUser: s.currentUser,
  }
}

/**
 * Keeps the reloj checador up to date with changes made elsewhere (a new employee, a PIN, a punch from a
 * phone): when it opens, when its tab regains focus and every few minutes. It asks first what changed and
 * downloads only that (lib/clockRefresh); without migration 025 it downloads everything, as before.
 *
 * `paused`: don't refresh now (someone is in the middle of clocking in — it would compete for the tablet's
 * CPU right then). A refresh that was due runs as soon as it resumes. Silent no-op in demo mode or offline.
 */
export function useLiveRefresh(paused = false) {
  const mode = useDataStore((s) => s.mode)
  const hydrateLive = useDataStore((s) => s.hydrateLive)
  const pausedRef = useRef(paused)
  const dueRef = useRef(false)
  const lastRef = useRef(0)
  const runningRef = useRef(false)
  const memoryRef = useRef<RefreshMemory | null>(null)
  const runRef = useRef<() => void>(() => undefined)

  useEffect(() => {
    pausedRef.current = paused
    if (!paused && dueRef.current) runRef.current()
  }, [paused])

  useEffect(() => {
    if (mode !== 'live') return

    const update = async () => {
      const result = await updateClock(
        {
          today: () => getToday('live'),
          now: Date.now,
          version: companyDataVersion,
          full: restoreSession,
          people: fetchClockPeople,
          recent: fetchRecentAttendance,
          onScreen,
          apply: hydrateLive,
          saveOffline: saveSnapshot,
          busy: () => pausedRef.current,
        },
        memoryRef.current,
      )
      memoryRef.current = result.memory
      // The sign-in is shared by every tab of this browser. If another tab signed in with a different
      // account, this screen would silently turn into that company — say so instead.
      if (result.switchedTo) {
        toast.info('Cambió la cuenta', `Se inició sesión con otra cuenta en este navegador: ahora ves ${result.switchedTo}.`)
      }
    }

    const refresh = (force = false) => {
      if (pausedRef.current) {
        dueRef.current = true
        return
      }
      if (runningRef.current) return
      if (!force && Date.now() - lastRef.current < MIN_REFRESH_GAP_MS) return
      dueRef.current = false
      lastRef.current = Date.now()
      runningRef.current = true
      update()
        .catch(() => {
          // Best-effort: offline or a transient hiccup just keeps showing the last known data.
        })
        .finally(() => {
          runningRef.current = false
        })
    }
    runRef.current = () => refresh()
    refresh(true)

    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    const onFocus = () => refresh()
    const tick = window.setInterval(() => {
      // Not while punches wait to be sent, nor with the screen hidden or without Internet.
      if (!navigator.onLine || document.visibilityState !== 'visible' || useSyncStore.getState().pending > 0) return
      refresh()
    }, EVERY_MS)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onFocus)
    return () => {
      window.clearInterval(tick)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onFocus)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode])
}
