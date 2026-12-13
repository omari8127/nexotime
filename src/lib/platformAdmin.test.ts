import { describe, expect, it } from 'vitest'
import {
  BULK_DELETE_WORD,
  companyState,
  deleteConfirmationFor,
  deleteConfirmed,
  splitForDelete,
  temporaryPassword,
  welcomeMessage,
  type PlatformCompany,
} from '@/lib/platformAdmin'
import { evaluateSubscription } from '@/lib/subscription'

const NOW = Date.parse('2026-12-10T12:00:00Z')
const day = (offset: number) => new Date(NOW + offset * 86_400_000).toISOString()
const company = (patch: Partial<PlatformCompany>): PlatformCompany => ({
  id: '1', name: 'A', created_at: day(-30), plan: 'profesional', subscription_status: 'active',
  trial_ends_at: day(-16), current_period_end: day(10), owner_name: 'B', owner_email: 'b@a.mx',
  active_employees: 3, last_login_at: null, total_paid: 0, last_payment_at: null, ...patch,
})

describe('vencimiento de una cuenta activa', () => {
  const active = (currentPeriodEnd: string | null) =>
    evaluateSubscription({ plan: 'profesional', status: 'active', trialEndsAt: day(-30), currentPeriodEnd }, NOW)

  it('entra mientras el pago está vigente o en sus 5 días de gracia', () => {
    expect(active(day(1)).allowed).toBe(true)
    expect(active(day(-4)).allowed).toBe(true)
  })
  it('se bloquea al pasar la gracia, sin que nadie cambie el estado', () => {
    expect(active(day(-6))).toEqual({ allowed: false, reason: 'past_due_expired' })
  })
  it('sin fecha de vencimiento no se bloquea', () => {
    expect(active(null).allowed).toBe(true)
  })
})

describe('estado en el panel', () => {
  it('distingue activa, en gracia, bloqueada, prueba y suspendida', () => {
    expect(companyState(company({}), NOW)).toBe('active')
    expect(companyState(company({ current_period_end: day(-2) }), NOW)).toBe('overdue')
    expect(companyState(company({ current_period_end: day(-20) }), NOW)).toBe('blocked')
    expect(companyState(company({ subscription_status: 'trialing', trial_ends_at: day(3) }), NOW)).toBe('trial')
    expect(companyState(company({ subscription_status: 'trialing', trial_ends_at: day(-1) }), NOW)).toBe('blocked')
    expect(companyState(company({ subscription_status: 'canceled' }), NOW)).toBe('suspended')
  })
})

describe('eliminar empresas', () => {
  const unpaid = company({ id: 'a', name: 'Prueba Uno', total_paid: 0 })
  const paid = company({ id: 'b', name: 'Cliente Real', total_paid: 1500 })

  it('las empresas con pagos nunca entran a un borrado en grupo', () => {
    const { deletable, withPayments } = splitForDelete([unpaid, paid, company({ id: 'c', total_paid: Number('0') })])
    expect(deletable.map((c) => c.id)).toEqual(['a', 'c'])
    expect(withPayments.map((c) => c.id)).toEqual(['b'])
  })

  it('una sola empresa pide su nombre; varias piden la palabra ELIMINAR', () => {
    expect(deleteConfirmationFor([unpaid])).toBe('Prueba Uno')
    expect(deleteConfirmationFor([unpaid, paid])).toBe(BULK_DELETE_WORD)
  })

  it('mayúsculas y espacios de más no estorban, pero un nombre distinto sí', () => {
    expect(deleteConfirmed('  prueba uno ', [unpaid])).toBe(true)
    expect(deleteConfirmed('Prueba Dos', [unpaid])).toBe(false)
    expect(deleteConfirmed('eliminar', [unpaid, paid])).toBe(true)
    expect(deleteConfirmed('Prueba Uno', [unpaid, paid])).toBe(false)
    expect(deleteConfirmed('', [])).toBe(false)
  })
})

describe('contraseña temporal', () => {
  it('tiene el largo pedido, sin letras que se confundan, y no se repite', () => {
    const a = temporaryPassword()
    expect(a).toMatch(/^[A-HJKMNP-Za-hjkmnp-z2-9]{12}$/)
    expect(temporaryPassword()).not.toBe(a)
  })
})

describe('mensaje de acceso para el cliente', () => {
  it('dice el correo, el RFC y la contraseña', () => {
    const text = welcomeMessage('https://x.mx', 'ABC010203XY9', 'ana@x.mx', 'Clave1234')
    expect(text).toContain('Correo: ana@x.mx')
    expect(text).toContain('RFC de su empresa: ABC010203XY9')
    expect(text).toContain('Contraseña temporal: Clave1234')
  })

  it('sin RFC guardado no deja el renglón vacío', () => {
    expect(welcomeMessage('https://x.mx', '', 'ana@x.mx', 'Clave1234')).not.toContain('RFC')
  })
})
