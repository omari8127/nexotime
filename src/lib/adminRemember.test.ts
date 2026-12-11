import { describe, expect, it } from 'vitest'
import {
  REMEMBER_KEY,
  adminStorage,
  clearRemembered,
  rememberedUntil,
  setRemembered,
  type KV,
} from '@/lib/adminRemember'

const memory = (): KV & { data: Map<string, string> } => {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  }
}

const DAY = 86_400_000
const T0 = Date.parse('2026-12-11T12:00:00Z')

describe('recordar este equipo', () => {
  it('dura 30 días desde que se marca y no antes de eso', () => {
    const local = memory()
    expect(rememberedUntil(local, T0)).toBeNull()
    const until = setRemembered(local, T0)
    expect(until).toBe(T0 + 30 * DAY)
    expect(rememberedUntil(local, T0 + 29 * DAY)).toBe(until)
    expect(rememberedUntil(local, T0 + 30 * DAY)).toBeNull()
  })

  it('olvidar el equipo lo borra', () => {
    const local = memory()
    setRemembered(local, T0)
    clearRemembered(local)
    expect(rememberedUntil(local, T0)).toBeNull()
  })

  it('un valor dañado cuenta como "no recordado"', () => {
    const local = memory()
    local.setItem(REMEMBER_KEY, 'abc')
    expect(rememberedUntil(local, T0)).toBeNull()
  })
})

describe('dónde se guarda la sesión del panel', () => {
  it('sin recordar: solo en la sesión del navegador (se pierde al cerrar la pestaña)', () => {
    const local = memory()
    const session = memory()
    const store = adminStorage(local, session, () => T0)
    store.setItem('sb', 'token')
    expect(session.getItem('sb')).toBe('token')
    expect(local.getItem('sb')).toBeNull()
    expect(store.getItem('sb')).toBe('token')
  })

  it('recordando: en el almacenamiento que sobrevive, y ya no en la sesión', () => {
    const local = memory()
    const session = memory()
    setRemembered(local, T0)
    session.setItem('sb', 'aal1')
    const store = adminStorage(local, session, () => T0)
    store.setItem('sb', 'aal2')
    expect(local.getItem('sb')).toBe('aal2')
    expect(session.getItem('sb')).toBeNull()
    // Una "pestaña nueva" (sesión vacía) sigue viendo la sesión recordada.
    expect(adminStorage(local, memory(), () => T0 + DAY).getItem('sb')).toBe('aal2')
  })

  it('cuando se acaban los 30 días, la sesión guardada se ignora y se borra', () => {
    const local = memory()
    setRemembered(local, T0)
    adminStorage(local, memory(), () => T0).setItem('sb', 'aal2')
    const later = adminStorage(local, memory(), () => T0 + 31 * DAY)
    expect(later.getItem('sb')).toBeNull()
    expect(local.getItem('sb')).toBeNull()
  })

  it('cerrar sesión borra la sesión de los dos lugares', () => {
    const local = memory()
    const session = memory()
    local.setItem('sb', 'x')
    session.setItem('sb', 'y')
    adminStorage(local, session, () => T0).removeItem('sb')
    expect(local.getItem('sb')).toBeNull()
    expect(session.getItem('sb')).toBeNull()
  })
})
