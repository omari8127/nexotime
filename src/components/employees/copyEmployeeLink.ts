import { toast } from '@/components/ui/toast'
import { portalLink } from '@/lib/companyAccess'
import type { Company, Employee } from '@/types'

/** "Copiar link para empleado <Nombre>": the address with the company's RFC and the person's number. Never the PIN. */
export async function copyEmployeeLink(company: Company, employee: Employee) {
  const link = portalLink(window.location.origin, company, employee.employeeNumber)
  if (!link) {
    toast.error('Falta el RFC de la empresa', 'Captúralo en Configuración → Empresa.')
    return
  }
  try {
    await navigator.clipboard.writeText(link)
  } catch {
    toast.error('No se pudo copiar', link)
    return
  }
  const missing = [
    !employee.pin ? 'no tiene PIN (asígnale uno en Editar)' : '',
    employee.portalPunch === false ? 'no tiene permiso para checar desde el celular' : '',
  ].filter(Boolean)
  if (missing.length > 0) toast.info(`Link copiado, pero ojo: ${employee.firstName}`, missing.join(' y '))
  else toast.success('Link copiado', `Envíaselo a ${employee.firstName}: podrá entrar y ponerlo como ícono.`)
}
