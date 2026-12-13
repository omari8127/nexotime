import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Incidencia } from '@/types'

const calls: string[] = []
let existing: { id: string }[] = []

vi.mock('@/lib/supabaseClient', () => ({
  supabase: {
    from: (table: string) => ({
      update: () => ({
        eq: () => ({
          select: async () => {
            calls.push(`update ${table}`)
            return { data: existing, error: null }
          },
        }),
      }),
      upsert: async () => {
        calls.push(`insert ${table}`)
        return { error: null }
      },
    }),
  },
}))

const { liveUpsertIncidencia } = await import('./liveApi')
const incidencia = { id: 'i1' } as Incidencia

beforeEach(() => {
  calls.length = 0
})

describe('guardar una incidencia o corrección', () => {
  it('al revisar una que ya existe solo actualiza: la regla de «fila nueva» no la puede rechazar', async () => {
    existing = [{ id: 'i1' }]
    await liveUpsertIncidencia(incidencia)
    expect(calls).toEqual(['update incidencias'])
  })

  it('una nueva se crea', async () => {
    existing = []
    await liveUpsertIncidencia(incidencia)
    expect(calls).toEqual(['update incidencias', 'insert incidencias'])
  })
})
