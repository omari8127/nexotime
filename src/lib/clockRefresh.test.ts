import { describe, expect, it } from 'vitest'
import { FULL_EVERY_MS, mergeRecent, planRefresh, type CompanyVersion, type RefreshMemory } from '@/lib/clockRefresh'

const version: CompanyVersion = { company: 'c1', people: 'p1', recent: 'r1' }
const NOW = 1_800_000_000_000
const memory: RefreshMemory = { version, fullAt: NOW - 3_600_000 }

describe('qué descarga el reloj en cada revisión', () => {
  it('nada si no cambió nada', () => {
    expect(planRefresh(memory, { ...version }, 'c1', NOW)).toEqual({ kind: 'none' })
  })
  it('solo la parte que cambió', () => {
    expect(planRefresh(memory, { ...version, people: 'p2' }, 'c1', NOW)).toEqual({ kind: 'partial', people: true, recent: false })
    expect(planRefresh(memory, { ...version, recent: 'r2' }, 'c1', NOW)).toEqual({ kind: 'partial', people: false, recent: true })
    expect(planRefresh(memory, { ...version, people: 'p2', recent: 'r2' }, 'c1', NOW)).toEqual({ kind: 'partial', people: true, recent: true })
  })
  it('todo, como antes, si no hay huella (sin la migración 025 o con un error) o es la primera vez', () => {
    expect(planRefresh(memory, null, 'c1', NOW)).toEqual({ kind: 'full' })
    expect(planRefresh(null, version, 'c1', NOW)).toEqual({ kind: 'full' })
  })
  it('todo si la sesión cambió de empresa', () => {
    expect(planRefresh(memory, { ...version, company: 'c2' }, 'c1', NOW)).toEqual({ kind: 'full' })
    expect(planRefresh(memory, version, 'otra', NOW)).toEqual({ kind: 'full' })
  })
  it('todo una vez al día, aunque no haya cambios', () => {
    expect(planRefresh({ ...memory, fullAt: NOW - FULL_EVERY_MS }, version, 'c1', NOW)).toEqual({ kind: 'full' })
  })
})

describe('mezclar las checadas recientes', () => {
  const r = (id: string, date: string) => ({ id, date })
  it('reemplaza los días recientes por los del servidor y conserva los anteriores', () => {
    const current = [r('hoy-viejo', '2026-12-13'), r('ayer', '2026-12-12'), r('antiguo', '2026-11-01')]
    const fresh = [r('hoy-nuevo', '2026-12-13'), r('ayer', '2026-12-12')]
    expect(mergeRecent(current, fresh, '2026-12-05').map((x) => x.id)).toEqual(['hoy-nuevo', 'ayer', 'antiguo'])
  })
  it('algo borrado en el servidor desaparece, sin tocar lo anterior', () => {
    expect(mergeRecent([r('a', '2026-12-13'), r('b', '2026-10-01')], [], '2026-12-05').map((x) => x.id)).toEqual(['b'])
  })
})
