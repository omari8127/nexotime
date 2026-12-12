import { toast } from '@/components/ui/toast'
import { portalLink, secretLink } from '@/lib/companyAccess'
import { pinProblem } from '@/lib/pin'
import { liveEmployeeLinkCode } from '@/services/live/liveApi'
import { useDataStore } from '@/store/dataStore'
import type { Company, Employee } from '@/types'

interface LinkToShare {
  url: string
  /** False: the older address with RFC and number (demo, or a database without migration 026). */
  secret: boolean
}

async function linkFor(company: Company, employee: Employee, renew: boolean): Promise<LinkToShare> {
  if (useDataStore.getState().mode === 'live') {
    const code = await liveEmployeeLinkCode(employee.id, renew)
    if (code) return { url: secretLink(window.location.origin, code), secret: true }
  }
  const url = portalLink(window.location.origin, company, employee.employeeNumber)
  if (!url) throw new Error('Falta el RFC de la empresa. Captúralo en Configuración → Empresa.')
  return { url, secret: false }
}

/** Safari only lets a page write to the clipboard during the tap itself, so the text is handed over as a promise. */
async function writeClipboard(text: Promise<string>) {
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    try {
      const blob = text.then((t) => new Blob([t], { type: 'text/plain' }))
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })])
      return
    } catch {
      /* some browsers refuse the promise form: try the plain one */
    }
  }
  await navigator.clipboard.writeText(await text)
}

/**
 * "Copiar link para empleado <Nombre>": their secret link (never the PIN). `renew` makes a new one and voids
 * the previous one, for a link that was forwarded or a lost phone.
 */
export async function copyEmployeeLink(company: Company, employee: Employee, { renew = false } = {}) {
  const pending = linkFor(company, employee, renew)
  const text = pending.then((l) => l.url)
  let copied = true
  try {
    await writeClipboard(text)
  } catch {
    copied = false
  }

  let link: LinkToShare
  try {
    link = await pending
  } catch (e) {
    toast.error('No se pudo crear el link', e instanceof Error ? e.message : 'Inténtalo de nuevo.')
    return
  }
  if (!copied) {
    toast.error('No se pudo copiar', link.url)
    return
  }

  if (renew && !link.secret) {
    toast.error('El link no se cambió', 'Falta instalar la migración 026 en la base de datos.')
    return
  }

  const title = renew ? 'Link nuevo copiado' : 'Link copiado'
  const warnings = [
    !employee.pin ? 'no tiene PIN (asígnale uno en Editar)' : '',
    employee.pin && pinProblem(employee.pin, employee.employeeNumber) ? 'tiene un PIN muy fácil de adivinar (cámbialo en Editar)' : '',
    employee.portalPunch === false ? 'no tiene permiso para checar desde el celular' : '',
  ].filter(Boolean)
  if (warnings.length > 0) toast.info(`${title}, pero ojo: ${employee.firstName}`, warnings.join(' y '))
  else if (renew) toast.success(title, `El anterior ya no sirve. Envíale este a ${employee.firstName}.`)
  else toast.success(title, `Envíaselo a ${employee.firstName}: podrá entrar y ponerlo como ícono.`)
}
