import { describe, expect, it } from 'vitest'
import { cleanCode, friendlyCodeError, isCompleteCode, leavesThePanel, requiresPanelCode } from '@/lib/panelCode'
import type { RoleKey } from '@/types'

describe('quién tiene que escribir el código', () => {
  const staff: RoleKey[] = ['owner', 'admin', 'hr', 'supervisor']
  it('todo el que trabaja en el panel, siempre que haya cuentas reales', () => {
    for (const role of staff) expect(requiresPanelCode(role, 'live'), role).toBe(true)
  })
  it('el empleado y la cuenta del reloj no abren el panel, así que no lo escriben', () => {
    expect(requiresPanelCode('employee', 'live')).toBe(false)
    expect(requiresPanelCode('kiosk', 'live')).toBe(false)
  })
  it('la demostración no pide nada', () => {
    for (const role of staff) expect(requiresPanelCode(role, 'demo'), role).toBe(false)
  })
})

describe('cuándo se cierra el panel', () => {
  it('al ir a la bienvenida, al reloj, al portal del empleado o al inicio de sesión', () => {
    for (const path of ['/bienvenida', '/clock', '/login', '/empleado', '/empleado/ABC123', '/activar', '/signup']) {
      expect(leavesThePanel(path), path).toBe(true)
    }
  })
  it('al moverse dentro del panel, no', () => {
    for (const path of ['/', '/empleados', '/empleados/abc', '/asistencia', '/cierre', '/configuracion', '/soporte']) {
      expect(leavesThePanel(path), path).toBe(false)
    }
  })
})

describe('el código escrito', () => {
  it('deja solo los números y a lo más seis', () => {
    expect(cleanCode('123 456')).toBe('123456')
    expect(cleanCode('12a3-4b56')).toBe('123456')
    expect(cleanCode('1234567890')).toBe('123456')
  })
  it('está completo con seis números', () => {
    expect(isCompleteCode('12345')).toBe(false)
    expect(isCompleteCode('123 456')).toBe(true)
  })
})

describe('mensajes en español', () => {
  it('traduce los de Supabase', () => {
    expect(friendlyCodeError('Invalid TOTP code entered')).toMatch(/Código incorrecto/)
    expect(friendlyCodeError('For security purposes, you can only request this after 20 seconds')).toMatch(/Demasiados intentos/)
    expect(friendlyCodeError('TypeError: Failed to fetch')).toMatch(/Sin conexión/)
    expect(friendlyCodeError('Auth session missing!')).toMatch(/sesión venció/)
    expect(friendlyCodeError('algo raro')).toBe('algo raro')
  })
})
