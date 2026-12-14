/**
 * "Mantener sesión iniciada en este equipo".
 *
 * The company session is kept in localStorage (it survives closing the browser) unless the person signed in
 * without ticking that box: then it lives in sessionStorage and ends with the tab. The mark that says so is
 * per tab, so a session that was already saved on a device (the reloj's, any sign-in from before this existed)
 * is read exactly as it always was.
 */
export const TEMPORARY_KEY = 'nexotime.session.temporary'

/** The part of the Storage API both the browser and the tests provide. */
export interface KV {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** supabase-js names the session entry "sb-<project>-auth-token". */
const isSessionKey = (key: string) => key.endsWith('-auth-token')

export function sessionKeeper(local: () => KV, tab: () => KV) {
  // Set by a sign-in without "mantener": the session it saves replaces the one this device had kept.
  let replaceKept = false
  let sessionKey: string | null = null
  // Private browsing may refuse storage: the session then simply is not remembered.
  const safe = <T>(fn: () => T, fallback: T): T => {
    try {
      return fn()
    } catch {
      return fallback
    }
  }
  const isTemporary = () => safe(() => tab().getItem(TEMPORARY_KEY) === '1', false)
  const mark = (temporary: boolean) =>
    safe(() => (temporary ? tab().setItem(TEMPORARY_KEY, '1') : tab().removeItem(TEMPORARY_KEY)), undefined)
  const here = () => (isTemporary() ? tab() : local())

  const storage: KV = {
    getItem(key) {
      if (isSessionKey(key)) sessionKey = key
      return safe(() => here().getItem(key), null)
    },
    setItem(key, value) {
      if (isSessionKey(key)) sessionKey = key
      safe(() => here().setItem(key, value), undefined)
      if (replaceKept && isSessionKey(key) && isTemporary()) {
        replaceKept = false
        safe(() => local().removeItem(key), undefined)
      }
    },
    removeItem(key) {
      safe(() => here().removeItem(key), undefined)
    },
  }

  return {
    storage,
    isTemporary,
    /** Call right before signing in. Returns how to undo it when the sign-in fails. */
    beginSignIn(keep: boolean): () => void {
      const before = isTemporary()
      mark(!keep)
      replaceKept = !keep
      return () => {
        replaceKept = false
        mark(before)
      }
    },
    /** This device became the reloj: its session must survive closing the app. */
    keep() {
      if (!isTemporary()) return
      const key = sessionKey
      const value = key ? safe(() => tab().getItem(key), null) : null
      if (key && value != null) {
        safe(() => local().setItem(key, value), undefined)
        safe(() => tab().removeItem(key), undefined)
      }
      mark(false)
    },
    /** Whether this tab still has a session of its own (another tab signing out does not end it). */
    hasSession(): boolean {
      return sessionKey != null && safe(() => here().getItem(sessionKey as string), null) != null
    },
  }
}

export const panelSession = sessionKeeper(
  () => localStorage,
  () => sessionStorage,
)
