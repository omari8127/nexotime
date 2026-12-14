import { createClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it } from 'vitest'
import { TEMPORARY_KEY, sessionKeeper, type KV } from './sessionKeep'

const memory = () => {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  }
}

const KEY = 'sb-proyecto-auth-token'
const user = { id: 'u1', aud: 'authenticated', email: 'a@b.mx' }
const jwt = `x.${btoa(JSON.stringify({ sub: 'u1', exp: 9999999999 }))}.y`

/** A browser: one localStorage, one sessionStorage per tab, and a pretend auth server. */
function browser() {
  const local = memory()
  const calls: string[] = []
  const fetcher = async (input: RequestInfo | URL) => {
    const url = String(input)
    calls.push(url)
    if (url.includes('/token')) {
      const body = { access_token: jwt, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, user }
      return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    return new Response(null, { status: 204 })
  }
  const openTab = (tab = memory()) => {
    const keeper = sessionKeeper(
      () => local,
      () => tab,
    )
    const client = createClient('https://proyecto.supabase.co', 'anon', {
      auth: { storage: keeper.storage as KV, storageKey: KEY, persistSession: true, autoRefreshToken: false },
      global: { fetch: fetcher as typeof fetch },
    })
    const login = async (keep: boolean) => {
      keeper.beginSignIn(keep)
      await client.auth.signInWithPassword({ email: user.email, password: 'x' })
    }
    const signedIn = async () => !!(await client.auth.getSession()).data.session
    return { keeper, client, tab, login, signedIn }
  }
  return { local, calls, openTab }
}

describe('mantener sesión iniciada', () => {
  let b: ReturnType<typeof browser>
  beforeEach(() => {
    b = browser()
  })

  it('sin marcarlo, la sesión vive solo en la pestaña: otra pestaña pide contraseña', async () => {
    const a = b.openTab()
    await a.login(false)
    expect(await a.signedIn()).toBe(true)
    expect(b.local.data.has(KEY)).toBe(false)
    expect(await b.openTab().signedIn()).toBe(false)
  })

  it('recargar la misma pestaña no pide contraseña', async () => {
    const a = b.openTab()
    await a.login(false)
    expect(await b.openTab(a.tab).signedIn()).toBe(true)
  })

  it('marcado, sigue iniciada al volver a abrir el navegador', async () => {
    await b.openTab().login(true)
    expect(await b.openTab().signedIn()).toBe(true)
  })

  it('una sesión guardada antes de este cambio (el iPad) se sigue leyendo igual', async () => {
    await b.openTab().login(true)
    const after = b.openTab()
    expect(after.tab.data.has(TEMPORARY_KEY)).toBe(false)
    expect(await after.signedIn()).toBe(true)
  })

  it('entrar sin marcar reemplaza la sesión que el equipo tenía guardada', async () => {
    await b.openTab().login(true)
    await b.openTab().login(false)
    expect(b.local.data.has(KEY)).toBe(false)
  })

  it('al volverse reloj, la sesión de la pestaña pasa a quedarse en el equipo', async () => {
    const a = b.openTab()
    await a.login(false)
    await a.signedIn()
    a.keeper.keep()
    expect(await a.signedIn()).toBe(true)
    expect(await b.openTab().signedIn()).toBe(true)
  })

  it('si la contraseña falla, la pestaña queda como estaba', async () => {
    await b.openTab().login(true)
    const a = b.openTab()
    a.keeper.beginSignIn(false)()
    expect(await a.signedIn()).toBe(true)
  })

  it('cerrar sesión cierra solo este equipo', async () => {
    const a = b.openTab()
    await a.login(true)
    await a.client.auth.signOut({ scope: 'local' })
    expect(b.calls.some((u) => u.includes('/logout?scope=local'))).toBe(true)
    expect(await a.signedIn()).toBe(false)
  })

  it('cerrar la sesión de una pestaña temporal no cuenta como cierre para la que la tiene guardada', async () => {
    const clock = b.openTab()
    await clock.login(true)
    const other = b.openTab()
    other.keeper.beginSignIn(false)
    expect(other.keeper.isTemporary()).toBe(true)
    await other.client.auth.signOut({ scope: 'local' })
    await clock.signedIn()
    expect(clock.keeper.hasSession()).toBe(true)
  })
})
