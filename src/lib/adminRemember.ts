/**
 * "Recordar este equipo por 30 días" in the platform owner's panel.
 *
 * The panel keeps its session in sessionStorage, so closing the tab ends it and the next visit asks for the
 * password and the 6-digit code again. When the owner ticks the box, the session (which already carries the
 * code's second step) is kept in localStorage instead, and a marker stores the day it stops being remembered.
 * Nothing is weakened on the server: the database still requires a session that passed the second step.
 */
export const REMEMBER_KEY = 'nexotime.admin.remember'
export const REMEMBER_DAYS = 30

/** The part of the Storage API both the browser and the tests provide. */
export interface KV {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

const DAY_MS = 86_400_000

/** Epoch ms until which this computer is remembered, or null when it is not (or the time ran out). */
export function rememberedUntil(local: KV, now: number = Date.now()): number | null {
  try {
    const until = Number(local.getItem(REMEMBER_KEY))
    return Number.isFinite(until) && until > now ? until : null
  } catch {
    return null
  }
}

export function setRemembered(local: KV, now: number = Date.now(), days: number = REMEMBER_DAYS): number {
  const until = now + days * DAY_MS
  local.setItem(REMEMBER_KEY, String(until))
  return until
}

export function clearRemembered(local: KV): void {
  local.removeItem(REMEMBER_KEY)
}

/**
 * The storage the panel's Supabase client uses. While the computer is remembered everything it saves goes to
 * `local`; otherwise to `session`. When the remembering has run out, whatever is left in `local` is ignored
 * and removed, so an expired computer simply asks for the code again.
 */
export function adminStorage(local: KV, session: KV, clock: () => number = Date.now): KV {
  const remembered = () => rememberedUntil(local, clock()) !== null
  return {
    getItem(key) {
      if (remembered()) return local.getItem(key) ?? session.getItem(key)
      local.removeItem(key)
      return session.getItem(key)
    },
    setItem(key, value) {
      if (remembered()) {
        local.setItem(key, value)
        session.removeItem(key)
      } else {
        session.setItem(key, value)
        local.removeItem(key)
      }
    },
    removeItem(key) {
      local.removeItem(key)
      session.removeItem(key)
    },
  }
}
