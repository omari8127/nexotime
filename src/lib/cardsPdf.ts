/**
 * A PDF with badges in their real size (54 × 85.6 mm), nine per letter-size sheet. Written by hand so
 * the app needs no PDF library: each badge is a JPEG placed on the page. Pure.
 */
export interface CardImage {
  jpeg: Uint8Array
  /** Pixels of the JPEG. */
  width: number
  height: number
}

const PT_PER_MM = 72 / 25.4
const PAGE = { width: 215.9, height: 279.4 } // carta
const CARD = { width: 54, height: 85.6 }
const GAP = 4
export const CARDS_PER_PAGE = 9

const num = (mm: number) => (mm * PT_PER_MM).toFixed(2)

export function cardsPdf(cards: CardImage[]): Uint8Array {
  const chunks: Uint8Array[] = []
  const offsets: number[] = []
  let length = 0
  const encoder = new TextEncoder()
  const push = (data: string | Uint8Array) => {
    const bytes = typeof data === 'string' ? encoder.encode(data) : data
    chunks.push(bytes)
    length += bytes.length
  }
  const object = (id: number, ...parts: Array<string | Uint8Array>) => {
    offsets[id] = length
    push(`${id} 0 obj\n`)
    parts.forEach(push)
    push('\nendobj\n')
  }

  const pages = Math.ceil(cards.length / CARDS_PER_PAGE)
  // 1 = catalog, 2 = page list, then per page: the page and its drawing, then one image per card.
  const pageId = (p: number) => 3 + p * 2
  const imageId = (i: number) => 3 + pages * 2 + i
  const left = (PAGE.width - 3 * CARD.width - 2 * GAP) / 2
  const top = (PAGE.height - 3 * CARD.height - 2 * GAP) / 2

  push('%PDF-1.4\n')
  object(1, '<< /Type /Catalog /Pages 2 0 R >>')
  object(2, `<< /Type /Pages /Count ${pages} /Kids [${Array.from({ length: pages }, (_, p) => `${pageId(p)} 0 R`).join(' ')}] >>`)

  for (let p = 0; p < pages; p++) {
    const onPage = cards.slice(p * CARDS_PER_PAGE, (p + 1) * CARDS_PER_PAGE).map((_, n) => p * CARDS_PER_PAGE + n)
    const images = onPage.map((i) => `/I${i} ${imageId(i)} 0 R`).join(' ')
    object(
      pageId(p),
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(PAGE.width)} ${num(PAGE.height)}] ` +
        `/Resources << /XObject << ${images} >> >> /Contents ${pageId(p) + 1} 0 R >>`,
    )
    const drawing = onPage
      .map((i, n) => {
        const x = left + (n % 3) * (CARD.width + GAP)
        const y = PAGE.height - top - Math.floor(n / 3) * (CARD.height + GAP) - CARD.height
        return `q ${num(CARD.width)} 0 0 ${num(CARD.height)} ${num(x)} ${num(y)} cm /I${i} Do Q`
      })
      .join('\n')
    object(pageId(p) + 1, `<< /Length ${drawing.length} >>\nstream\n${drawing}\nendstream`)
  }

  cards.forEach((card, i) => {
    object(
      imageId(i),
      `<< /Type /XObject /Subtype /Image /Width ${card.width} /Height ${card.height} /ColorSpace /DeviceRGB ` +
        `/BitsPerComponent 8 /Filter /DCTDecode /Length ${card.jpeg.length} >>\nstream\n`,
      card.jpeg,
      '\nendstream',
    )
  })

  const size = 3 + pages * 2 + cards.length
  const xref = length
  push(`xref\n0 ${size}\n0000000000 65535 f \n`)
  for (let id = 1; id < size; id++) push(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`)
  push(`trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`)

  const file = new Uint8Array(length)
  let at = 0
  for (const chunk of chunks) {
    file.set(chunk, at)
    at += chunk.length
  }
  return file
}
