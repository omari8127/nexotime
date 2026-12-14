import { describe, expect, it } from 'vitest'
import { idleReturnMs } from './kiosk'

describe('regreso al inicio por inactividad', () => {
  it('toda pantalla a medias regresa sola', () => {
    for (const screen of ['method', 'qr', 'barcode', 'number', 'punch', 'face', 'verify']) {
      expect(idleReturnMs(screen, true)).toBeGreaterThanOrEqual(30_000)
    }
    expect(idleReturnMs('confirm', false)).toBe(30_000)
  })
  it('las que ya salen solas no se cortan', () => {
    for (const screen of ['idle', 'success', 'blocked']) expect(idleReturnMs(screen, true)).toBeNull()
    expect(idleReturnMs('confirm', true)).toBeNull()
  })
})
