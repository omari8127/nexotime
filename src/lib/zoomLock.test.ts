import { describe, expect, it } from 'vitest'
import { viewportFor, zoomAllowed } from './zoomLock'

describe('zoom lock', () => {
  it('blocks zoom in the program', () => {
    for (const path of ['/', '/clock', '/empleado', '/activar', '/login', '/asistencia']) {
      expect(zoomAllowed(path)).toBe(false)
      expect(viewportFor(path)).toContain('user-scalable=no')
    }
  })

  it('leaves the public website zoomable', () => {
    for (const path of ['/bienvenida', '/bienvenida/', '/privacidad', '/terminos', '/cookies', '/aviso-legal']) {
      expect(zoomAllowed(path)).toBe(true)
      expect(viewportFor(path)).not.toContain('user-scalable')
    }
  })
})
