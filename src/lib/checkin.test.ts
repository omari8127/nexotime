import { describe, expect, it } from 'vitest'
import { requiresEntryPhoto, resolveCheckin } from './checkin'
import type { AttendanceSettings, CheckinSettings } from '@/types'

const settings = (checkin?: CheckinSettings) => ({ checkin }) as AttendanceSettings

describe('métodos de registro', () => {
  it('sin configurar, todo está encendido, incluida la foto', () => {
    expect(resolveCheckin(settings())).toEqual({ photo: true, face: true, qr: true, barcode: true, number: true })
    expect(requiresEntryPhoto(settings(), 'employee_number', 'entry')).toBe(true)
  })

  it('sin foto, ninguna entrada la pide', () => {
    for (const method of ['employee_number', 'pin', 'qr', 'barcode'] as const) {
      expect(requiresEntryPhoto(settings({ photo: false }), method, 'entry')).toBe(false)
    }
  })

  it('apagar un método no toca los demás', () => {
    expect(resolveCheckin(settings({ qr: false }))).toMatchObject({ qr: false, barcode: true, number: true })
  })

  it('nunca deja el reloj sin forma de checar', () => {
    const none = { face: false, qr: false, barcode: false, number: false }
    expect(resolveCheckin(settings(none)).number).toBe(true)
    // El plan sin rostro no cuenta el rostro como forma de entrar.
    expect(resolveCheckin(settings({ qr: false, barcode: false, number: false }), false).number).toBe(true)
  })
})
