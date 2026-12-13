import { describe, expect, it } from 'vitest'
import { companyAccessId, normalizeRfc, portalLink, rfcMatches, rfcProblem } from '@/lib/companyAccess'

describe('RFC de la empresa', () => {
  it('acepta empresas (12) y personas físicas (13), con espacios o guiones', () => {
    expect(rfcProblem('ABC010203XY9')).toBeNull()
    expect(rfcProblem('gome900101ab1')).toBeNull()
    expect(rfcProblem('ABC-010203-XY9')).toBeNull()
    expect(normalizeRfc(' abc 010203-xy9 ')).toBe('ABC010203XY9')
  })
  it('rechaza vacío o mal formado', () => {
    expect(rfcProblem('   ')).toMatch(/Escribe el RFC/)
    expect(rfcProblem('ABC123')).toMatch(/formato/)
    expect(rfcProblem('1234567890123')).toMatch(/formato/)
  })
})

describe('link para el empleado', () => {
  const company = { rfc: 'abc010203xy9', portalCode: 'K7M2P' }
  it('lleva el RFC y el número de empleado', () => {
    expect(portalLink('https://www.nexotime.net', company, 'EMP-007')).toBe(
      'https://www.nexotime.net/activar?modo=empleado&empresa=ABC010203XY9&numero=EMP-007',
    )
  })
  it('sin RFC todavía, usa el código anterior; sin nada, no hay link', () => {
    expect(companyAccessId({ rfc: '', portalCode: 'K7M2P' })).toBe('K7M2P')
    expect(portalLink('https://x.mx', { rfc: '', portalCode: undefined }, '1')).toBeNull()
  })
  it('sin número, solo la empresa', () => {
    expect(portalLink('https://x.mx', company)).toBe('https://x.mx/activar?modo=empleado&empresa=ABC010203XY9')
  })
})

describe('RFC en el acceso de la empresa', () => {
  it('acepta el RFC guardado, con espacios, guiones o minúsculas', () => {
    expect(rfcMatches('ABC010203XY9', ' abc-010203 xy9 ')).toBe(true)
  })

  it('rechaza otro RFC', () => {
    expect(rfcMatches('ABC010203XY9', 'XYZ010203AB1')).toBe(false)
  })

  it('una empresa que aún no guardó su RFC no se queda fuera', () => {
    expect(rfcMatches(null, 'ABC010203XY9')).toBe(true)
    expect(rfcMatches('', 'ABC010203XY9')).toBe(true)
  })
})
