import { describe, expect, it } from 'vitest'
import { cardsPdf } from '@/lib/cardsPdf'

const card = { jpeg: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), width: 1080, height: 1712 }
const text = (file: Uint8Array) => new TextDecoder('latin1').decode(file)

describe('PDF de gafetes', () => {
  it('pone nueve por hoja carta', () => {
    expect(text(cardsPdf(Array(9).fill(card)))).toContain('/Count 1 ')
    expect(text(cardsPdf(Array(10).fill(card)))).toContain('/Count 2 ')
  })

  it('cada objeto está donde dice el índice', () => {
    const file = text(cardsPdf(Array(11).fill(card)))
    const offsets = [...file.matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]))
    offsets.forEach((offset, i) => expect(file.slice(offset, offset + 12)).toMatch(new RegExp(`^${i + 1} 0 obj`)))
    expect(offsets).toHaveLength(2 + 2 * 2 + 11)
    const xref = Number(file.match(/startxref\n(\d+)/)![1])
    expect(file.slice(xref, xref + 4)).toBe('xref')
  })
})
