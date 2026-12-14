import { describe, expect, it } from 'vitest'
import { emailChangeError, emailChangeLanding, emailProblem } from './emailChange'

describe('enlaces del cambio de correo', () => {
  it('reconoce el primer enlace (falta el del otro correo)', () => {
    const hash = '#message=Confirmation+link+accepted.+Please+proceed+to+confirm+link+sent+to+the+other+email'
    expect(emailChangeLanding('/correo-confirmado', hash)).toBe('half')
    expect(emailChangeLanding('/', hash)).toBe('half')
  })

  it('reconoce el enlace que completa el cambio, aunque caiga en el inicio', () => {
    const hash = '#access_token=a&refresh_token=b&type=email_change'
    expect(emailChangeLanding('/correo-confirmado', hash)).toBe('done')
    expect(emailChangeLanding('/bienvenida', hash)).toBe('done')
  })

  it('reconoce el enlace vencido solo en su propia página', () => {
    const hash = '#error=access_denied&error_code=otp_expired'
    expect(emailChangeLanding('/correo-confirmado', hash)).toBe('failed')
    expect(emailChangeLanding('/nueva-contrasena', hash)).toBeNull()
  })

  it('no toca el enlace de recuperar contraseña ni las demás páginas', () => {
    expect(emailChangeLanding('/nueva-contrasena', '#access_token=a&type=recovery')).toBeNull()
    expect(emailChangeLanding('/dashboard', '')).toBeNull()
  })
})

describe('correo nuevo', () => {
  it('pide un correo completo y distinto', () => {
    expect(emailProblem('ana', 'a@b.mx')).not.toBeNull()
    expect(emailProblem(' A@B.MX ', 'a@b.mx')).toBe('Ese ya es tu correo actual.')
    expect(emailProblem('nuevo@b.mx', 'a@b.mx')).toBeNull()
  })

  it('explica los errores en español', () => {
    expect(emailChangeError('A user with this email address has already been registered')).toBe('Ese correo ya lo usa otra cuenta.')
    expect(emailChangeError('Email address not authorized')).toContain('soporte')
  })
})
