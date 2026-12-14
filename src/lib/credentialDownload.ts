/** Badges as files to keep or send: one as a PNG picture, many as a PDF. Same design as the printed one. */
import JsBarcode from 'jsbarcode'
import QRCode from 'qrcode'
import { cardsPdf, type CardImage } from '@/lib/cardsPdf'
import { credentialFacts } from '@/lib/credentialPrint'
import { credentialValue } from '@/lib/credentials'
import { triggerDownload } from '@/services/exportService'
import type { Employee } from '@/types'

/** Pixels per millimetre: about 500 dpi, sharp enough for a PVC card printer. */
const MM = 20
const WIDTH = 54 * MM
const HEIGHT = Math.round(85.6 * MM)
const PT = (25.4 / 72) * MM

const fileSafe = (text: string) =>
  text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase()

/** Draws a line centred at `y` (its baseline), cut with "…" if it does not fit. */
function line(ctx: CanvasRenderingContext2D, text: string, y: number, size: number, weight: number, color: string) {
  ctx.font = `${weight} ${size}px Inter, Arial, sans-serif`
  ctx.fillStyle = color
  const max = WIDTH - 8 * MM
  let shown = text
  while (shown.length > 1 && ctx.measureText(shown).width > max) shown = `${shown.slice(0, -2).trimEnd()}…`
  ctx.fillText(shown, WIDTH / 2, y)
}

async function drawCredential(employee: Employee, companyName: string, round: boolean): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Este navegador no permite crear la imagen.')
  ctx.textAlign = 'center'
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, WIDTH, HEIGHT)
  // The cut line, like the printed sheet.
  ctx.strokeStyle = '#94a3b8'
  ctx.lineWidth = 0.3 * MM
  ctx.beginPath()
  const inset = 0.15 * MM
  if (round && typeof ctx.roundRect === 'function') ctx.roundRect(inset, inset, WIDTH - 2 * inset, HEIGHT - 2 * inset, 3 * MM)
  else ctx.rect(inset, inset, WIDTH - 2 * inset, HEIGHT - 2 * inset)
  ctx.stroke()

  line(ctx, companyName.toUpperCase(), 6.4 * MM, 7 * PT, 600, '#64748b')

  const qr = credentialValue(employee, 'qr')
  const qrTop = 9 * MM
  const qrSize = 42 * MM
  if (qr) {
    const code = document.createElement('canvas')
    await QRCode.toCanvas(code, qr, {
      width: qrSize,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
    ctx.drawImage(code, (WIDTH - qrSize) / 2, qrTop, qrSize, qrSize)
  }

  let y = qrTop + qrSize + 2 * MM
  for (const fact of credentialFacts(employee)) {
    line(ctx, fact.label, y + 2 * MM, 6 * PT, 700, '#64748b')
    line(ctx, fact.value, y + 6.6 * MM, 12 * PT, 700, '#0f172a')
    y += 8.2 * MM
  }
  line(ctx, employee.fullName, y + 2.8 * MM, 7.5 * PT, 400, '#475569')

  const bar = credentialValue(employee, 'barcode')
  if (bar) {
    const code = document.createElement('canvas')
    JsBarcode(code, bar, {
      format: 'CODE128',
      height: 130,
      width: 6,
      margin: 40,
      fontSize: 46,
      textMargin: 6,
      background: '#ffffff',
      lineColor: '#0f172a',
    })
    const scale = Math.min((46 * MM) / code.width, (10 * MM) / code.height)
    const w = code.width * scale
    const h = code.height * scale
    ctx.drawImage(code, (WIDTH - w) / 2, HEIGHT - h - 2.5 * MM, w, h)
  }
  return canvas
}

function bytesOfDataUrl(url: string): Uint8Array {
  const binary = atob(url.slice(url.indexOf(',') + 1))
  return Uint8Array.from(binary, (c) => c.charCodeAt(0))
}

const printable = (e: Employee) => !!(credentialValue(e, 'qr') || credentialValue(e, 'barcode'))

/** One badge as a PNG picture. */
export async function downloadCredential(employee: Employee, companyName: string): Promise<void> {
  const canvas = await drawCredential(employee, companyName, true)
  const png = bytesOfDataUrl(canvas.toDataURL('image/png'))
  triggerDownload(png as BlobPart, `gafete-${fileSafe(`${employee.employeeNumber} ${employee.fullName}`)}.png`, 'image/png')
}

/** Several badges as one PDF, ready to print and cut. Returns how many went in. */
export async function downloadCredentials(employees: Employee[], companyName: string): Promise<number> {
  const list = employees.filter(printable)
  const cards: CardImage[] = []
  for (const employee of list) {
    const canvas = await drawCredential(employee, companyName, false)
    cards.push({ jpeg: bytesOfDataUrl(canvas.toDataURL('image/jpeg', 0.92)), width: canvas.width, height: canvas.height })
  }
  if (cards.length === 0) return 0
  triggerDownload(cardsPdf(cards) as BlobPart, `gafetes-${fileSafe(companyName)}.pdf`, 'application/pdf')
  return cards.length
}
