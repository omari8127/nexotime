import { describe, expect, it, vi } from 'vitest'
import { updateClock, type ClockDeps } from '@/services/live/clockUpdate'
import type { LiveBundle } from '@/services/live/liveApi'
import type { CompanyVersion, RefreshMemory } from '@/lib/clockRefresh'
import type { AttendanceRecord } from '@/types'

const NOW = 1_800_000_000_000
const rec = (id: string, date: string) => ({ id, date }) as AttendanceRecord
const version: CompanyVersion = { company: 'c1', people: 'p1', recent: 'r1' }
const memory: RefreshMemory = { version, fullAt: NOW - 3_600_000 }

/** A clock with one old day, one recent one, and some panel data that a partial refresh must not touch. */
function setup(next: CompanyVersion | null, over: Partial<ClockDeps> = {}) {
  let screen = {
    company: { id: 'c1', name: 'Mi empresa' },
    employees: [{ id: 'e1' }],
    attendance: [rec('hoy', '2026-12-13'), rec('viejo', '2026-10-01')],
    audit: [{ id: 'a1' }],
    payments: [{ id: 'pay1' }],
  } as unknown as LiveBundle
  const deps: ClockDeps = {
    today: () => '2026-12-13',
    now: () => NOW,
    version: vi.fn(async () => next),
    full: vi.fn(async () => ({ ...screen, attendance: [rec('completo', '2026-12-13')] })),
    people: vi.fn(async () => ({ employees: [{ id: 'e1' }, { id: 'e2' }] }) as never),
    recent: vi.fn(async () => [rec('hoy', '2026-12-13'), rec('celular', '2026-12-13')]),
    onScreen: () => screen,
    apply: vi.fn((b: LiveBundle) => {
      screen = b
    }),
    saveOffline: vi.fn(),
    busy: () => false,
    ...over,
  }
  return { deps, screen: () => screen, punch: (r: AttendanceRecord) => (screen = { ...screen, attendance: [r, ...screen.attendance] }) }
}

describe('una revisión del reloj', () => {
  it('sin cambios no descarga nada', async () => {
    const { deps } = setup(version)
    expect(await updateClock(deps, memory)).toEqual({ memory })
    expect(deps.full).not.toHaveBeenCalled()
    expect(deps.people).not.toHaveBeenCalled()
    expect(deps.recent).not.toHaveBeenCalled()
    expect(deps.apply).not.toHaveBeenCalled()
  })

  it('un empleado nuevo: baja solo los datos de la empresa, sin tocar las checadas ni lo demás', async () => {
    const { deps, screen } = setup({ ...version, people: 'p2' })
    const result = await updateClock(deps, memory)
    expect(deps.recent).not.toHaveBeenCalled()
    expect(deps.full).not.toHaveBeenCalled()
    expect(screen().employees).toHaveLength(2)
    expect(screen().attendance.map((r) => r.id)).toEqual(['hoy', 'viejo'])
    expect(screen().audit).toHaveLength(1)
    expect(screen().payments).toHaveLength(1)
    expect(result.memory?.version.people).toBe('p2')
    expect(deps.saveOffline).toHaveBeenCalledOnce()
  })

  it('una checada desde un celular: baja solo los últimos días y conserva lo anterior', async () => {
    const { deps, screen } = setup({ ...version, recent: 'r2' })
    await updateClock(deps, memory)
    expect(deps.people).not.toHaveBeenCalled()
    expect(deps.recent).toHaveBeenCalledWith('c1', '2026-12-05')
    expect(screen().attendance.map((r) => r.id)).toEqual(['hoy', 'celular', 'viejo'])
  })

  it('si alguien checa mientras descarga, no se aplica nada y la checada no se pierde', async () => {
    const t = setup({ ...version, recent: 'r2' })
    t.deps.recent = vi.fn(async () => {
      t.punch(rec('recien-checada', '2026-12-13'))
      return [rec('hoy', '2026-12-13')]
    })
    const result = await updateClock(t.deps, memory)
    expect(t.deps.apply).not.toHaveBeenCalled()
    expect(t.screen().attendance.map((r) => r.id)).toContain('recien-checada')
    expect(result.memory).toBe(memory) // se vuelve a intentar en la siguiente vuelta
  })

  it('si alguien está checando, tampoco se aplica', async () => {
    const { deps } = setup({ ...version, people: 'p2' }, { busy: () => true })
    expect((await updateClock(deps, memory)).memory).toBe(memory)
    expect(deps.apply).not.toHaveBeenCalled()
  })

  it('si la descarga falla, la pantalla queda igual', async () => {
    const { deps, screen } = setup(
      { ...version, people: 'p2' },
      { people: vi.fn(async () => Promise.reject(new Error('sin red'))) },
    )
    await expect(updateClock(deps, memory)).rejects.toThrow('sin red')
    expect(deps.apply).not.toHaveBeenCalled()
    expect(screen().employees).toHaveLength(1)
  })

  it('sin la migración 025 hace lo mismo de siempre: la descarga completa', async () => {
    const { deps, screen } = setup(null)
    const result = await updateClock(deps, memory)
    expect(deps.full).toHaveBeenCalledOnce()
    expect(screen().attendance.map((r) => r.id)).toEqual(['completo'])
    expect(result.memory).toBeNull()
  })

  it('la primera vez baja todo y recuerda la huella', async () => {
    const { deps } = setup(version)
    expect(await updateClock(deps, null)).toEqual({ memory: { version, fullAt: NOW }, switchedTo: undefined })
  })

  it('avisa si otra pestaña cambió de cuenta', async () => {
    const t = setup({ ...version, company: 'c2' })
    t.deps.full = vi.fn(async () => ({ ...t.screen(), company: { id: 'c2', name: 'Otra' } as never }))
    expect((await updateClock(t.deps, memory)).switchedTo).toBe('Otra')
  })
})
