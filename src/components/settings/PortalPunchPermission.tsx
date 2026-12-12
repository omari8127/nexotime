import { useState } from 'react'
import { Smartphone } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/toast'
import { usePermissions } from '@/hooks/useScopedData'
import { useDataStore } from '@/store/dataStore'

/**
 * Who may check in from the portal on their phone (migration 023). Each employee has the switch in their
 * own form (Empleados → Editar); here the company sees how many have it and can change everybody at once.
 */
export function PortalPunchPermission() {
  const employees = useDataStore((s) => s.employees)
  const updateEmployee = useDataStore((s) => s.updateEmployee)
  const currentUser = useDataStore((s) => s.currentUser)
  const { can } = usePermissions()
  const canEdit = can('employees.edit')
  const [confirm, setConfirm] = useState<'on' | 'off' | null>(null)

  const active = employees.filter((e) => e.status === 'active')
  const allowed = active.filter((e) => e.portalPunch !== false)

  const setAll = (value: boolean) => {
    let changed = 0
    for (const e of active) {
      if ((e.portalPunch !== false) === value) continue
      updateEmployee(e.id, value ? { portalPunch: true } : { portalPunch: false, remotePunch: false }, currentUser)
      changed += 1
    }
    setConfirm(null)
    toast.success(
      value ? 'Todos pueden checar desde el celular' : 'Nadie puede checar desde el celular',
      changed ? `Se actualizaron ${changed} empleados.` : 'No hubo nada que cambiar.',
    )
  }

  return (
    <div className="space-y-2 rounded-lg border border-border p-3.5">
      <div className="flex items-start gap-2.5">
        <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <div>
          <p className="text-sm font-medium">Quién puede checar desde el celular</p>
          <p className="text-xs text-muted-foreground">
            No todos tienen que poder: quien no tenga el permiso solo checa en el reloj checador (y desde su celular solo
            ve sus registros y pide vacaciones). Se cambia por empleado en Empleados → Editar; los nuevos empiezan sin
            permiso.
          </p>
        </div>
      </div>
      <p className="text-sm">
        <span className="font-semibold tabular-nums">{allowed.length}</span> de{' '}
        <span className="tabular-nums">{active.length}</span> empleados activos pueden checar desde el celular.
      </p>
      {canEdit && active.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {confirm ? (
            <>
              <Button size="sm" variant={confirm === 'off' ? 'destructive' : 'default'} onClick={() => setAll(confirm === 'on')}>
                {confirm === 'on' ? 'Sí, permitir a todos' : 'Sí, quitar a todos'}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setConfirm(null)}>
                Cancelar
              </Button>
            </>
          ) : (
            <>
              <Button size="sm" variant="secondary" disabled={allowed.length === 0} onClick={() => setConfirm('off')}>
                Quitar a todos
              </Button>
              <Button size="sm" variant="secondary" disabled={allowed.length === active.length} onClick={() => setConfirm('on')}>
                Permitir a todos
              </Button>
            </>
          )}
        </div>
      ) : null}
    </div>
  )
}
