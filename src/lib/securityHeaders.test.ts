// @vitest-environment node
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'

const csp: string = JSON.parse(fs.readFileSync('vercel.json', 'utf8'))
  .headers.flatMap((h: { headers: { key: string; value: string }[] }) => h.headers)
  .find((h: { key: string }) => h.key === 'Content-Security-Policy').value

describe('política de seguridad de la página', () => {
  it('permite el único script escrito dentro de index.html (si cambia, hay que actualizar vercel.json)', () => {
    const html = fs.readFileSync('index.html', 'utf8').replace(/\r\n/g, '\n')
    const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1])
    expect(inline).toHaveLength(1)
    expect(csp).toContain(`'sha256-${createHash('sha256').update(inline[0]).digest('base64')}'`)
  })

  it('no deja ejecutar código de fuera ni texto convertido en código', () => {
    const scripts = csp.split('; ').find((d) => d.startsWith('script-src'))!
    expect(scripts).not.toContain("'unsafe-inline'")
    expect(scripts).not.toContain("'unsafe-eval'")
    expect(scripts).not.toContain('http')
  })
})
