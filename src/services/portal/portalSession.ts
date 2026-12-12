/**
 * What the employee portal keeps on the phone:
 *  - the session key: on the employee's own phone it is kept for 30 days; on a company device (the reloj, a
 *    computer where the panel is signed in) only for this browser tab, so the next person starts from zero;
 *  - the company's RFC and the employee number, so only the PIN has to be typed next time.
 * The PIN is never stored.
 */
const TOKEN_KEY = 'nexotime.portal.session'
const DEVICE_KEY = 'nexotime.portal.device'

export interface RememberedAccess {
  code: string
  number: string
}

export function readPortalToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY) ?? localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

/** `remember`: keep it after the browser closes. `null` removes it from both places. */
export function savePortalToken(token: string | null, remember = false) {
  try {
    sessionStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(TOKEN_KEY)
    if (token) (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token)
  } catch {
    /* private mode: the session simply lasts until the page is closed */
  }
}

export function readRememberedAccess(): RememberedAccess {
  try {
    const raw = JSON.parse(localStorage.getItem(DEVICE_KEY) ?? '{}') as Partial<RememberedAccess>
    return { code: typeof raw.code === 'string' ? raw.code : '', number: typeof raw.number === 'string' ? raw.number : '' }
  } catch {
    return { code: '', number: '' }
  }
}

export function rememberAccess(access: RememberedAccess) {
  try {
    localStorage.setItem(DEVICE_KEY, JSON.stringify(access))
  } catch {
    /* ignore */
  }
}

/** The secret link this phone signed in with, so a finished session goes back to it. */
const LINK_KEY = 'nexotime.portal.link'

export function readRememberedLink(): string | null {
  try {
    return localStorage.getItem(LINK_KEY)
  } catch {
    return null
  }
}

export function rememberLink(code: string | null) {
  try {
    if (code) localStorage.setItem(LINK_KEY, code)
    else localStorage.removeItem(LINK_KEY)
  } catch {
    /* ignore */
  }
}
