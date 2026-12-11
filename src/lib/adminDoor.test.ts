import { describe, expect, it } from 'vitest'
import { isAdminPath, sha256Hex } from '@/lib/adminDoor'

const WORD = 'palabradepruebaxyz1234'

describe('dirección secreta del panel', () => {
  it('solo abre con la palabra exacta', async () => {
    const hash = await sha256Hex(WORD)
    expect(await isAdminPath(`/p/${WORD}`, hash)).toBe(true)
    expect(await isAdminPath(`/p/${WORD}/`, hash)).toBe(true)
    for (const path of ['/admin', '/p/', '/p/admin', `/p/${WORD}x`, `/${WORD}`, `/p/${WORD}/mas`]) {
      expect(await isAdminPath(path, hash)).toBe(false)
    }
  })
  it('no abre con una palabra inventada usando la configuración real', async () => {
    expect(await isAdminPath(`/p/${WORD}`)).toBe(false)
  })
})
