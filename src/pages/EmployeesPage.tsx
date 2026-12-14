import { useToday } from '@/hooks/useToday'
import { weekDays } from '@/lib/rotation'
import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Download, MoreHorizontal, Printer, QrCode, ScanFace, Search, Upload, UserPlus, Users } from 'lucide-react'
import { PageHeader, EmptyState } from '@/components/shared/PageHeader'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Card } from '@/components/ui/card'
import { Avatar } from '@/components/ui/misc'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Dropdown, DropdownItem } from '@/components/ui/dropdown'
import { EmployeeStatusBadge } from '@/components/shared/badges'
import { EmployeeFormDialog } from '@/components/employees/EmployeeFormDialog'
import { QrPreviewDialog } from '@/components/employees/QrPreviewDialog'
import { FaceEnrollDialog } from '@/components/employees/FaceEnrollDialog'
import { FACE_SAMPLE_TARGET, faceNeedsReenroll, faceSampleCount } from '@/lib/faceSamples'
import { useFeature } from '@/lib/license/features'
import { cn } from '@/lib/utils'
import { useScopedData, usePermissions } from '@/hooks/useScopedData'
import { useDataStore } from '@/store/dataStore'
import { copyEmployeeLink } from '@/components/employees/copyEmployeeLink'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { ImportEmployeesDialog } from '@/components/employees/ImportEmployeesDialog'
import { toast } from '@/components/ui/toast'
import { buildWorkbookPayload, downloadCSV } from '@/services/exportService'
import { printCredentials } from '@/lib/credentialPrint'
import { downloadCredentials } from '@/lib/credentialDownload'
import { formatTime12 } from '@/lib/utils'
import type { Employee } from '@/types'

/** "3/5 muestras": how much of the face registration is done — red none, amber partial, green complete. */
function FaceSamples({ count, outdated, onClick }: { count: number; outdated?: boolean; onClick?: () => void }) {
  const done = Math.min(count, FACE_SAMPLE_TARGET)
  const tone =
    outdated
      ? 'bg-amber-400/20 text-amber-800 dark:text-amber-200'
      : done === 0
      ? 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
      : done < FACE_SAMPLE_TARGET
        ? 'bg-amber-400/20 text-amber-800 dark:text-amber-200'
        : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
  // Samples of the previous face engine cannot be compared with the new one: the person registers again.
  const label = outdated ? 'Registrar de nuevo' : `${done}/${FACE_SAMPLE_TARGET} muestras`
  const className = cn(
    'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums',
    tone,
  )
  if (!onClick) {
    return (
      <span className={className}>
        <ScanFace className="h-3.5 w-3.5" />
        {label}
      </span>
    )
  }
  return (
    <button
      type="button"
      onClick={onClick}
      title={done === 0 ? 'Registrar rostro' : 'Volver a registrar el rostro'}
      className={cn(className, 'transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}
    >
      <ScanFace className="h-3.5 w-3.5" />
      {label}
    </button>
  )
}

export function EmployeesPage() {
  const navigate = useNavigate()
  const { employees, schedules, allBranches } = useScopedData()
  const company = useDataStore((s) => s.company)
  const departmentList = useMemo(
    () => [...new Set(employees.map((e) => e.department).filter(Boolean))].sort(),
    [employees],
  )
  const positionList = useMemo(
    () => [...new Set(employees.map((e) => e.position).filter(Boolean))].sort(),
    [employees],
  )
  const { can } = usePermissions()
  const today = useToday()
  const toggleStatus = useDataStore((s) => s.toggleEmployeeStatus)
  const currentUser = useDataStore((s) => s.currentUser)
  const regenerate = useDataStore((s) => s.regenerateCredentials)
  const isLive = useDataStore((s) => s.mode === 'live')
  // How many of the places they paid for are taken (everyone, not only what this user sees).
  const limit = useDataStore((s) => s.company.employeeLimit)
  const taken = useDataStore((s) => s.employees.filter((e) => e.status === 'active').length)
  const [legacyOpen, setLegacyOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  // QR codes from before the random format are guessable ("NXT:EMP-001"): offer to replace them.
  const legacy = useMemo(
    () =>
      employees.filter((e) => {
        const qr = e.identifications.find((i) => i.method === 'qr')?.value
        return !!qr && !qr.startsWith('NXT1-')
      }),
    [employees],
  )

  const [query, setQuery] = useState('')
  const [branch, setBranch] = useState('all')
  const [department, setDepartment] = useState('all')
  const [position, setPosition] = useState('all')
  const [status, setStatus] = useState('all')
  const [addOpen, setAddOpen] = useState(false)
  const [params, setParams] = useSearchParams()
  const askedNew = params.get('nuevo') === '1'
  const [editing, setEditing] = useState<Employee | undefined>()
  // Kept as an id so the dialog shows the fresh codes right after "Regenerar códigos".
  const [badgeId, setBadgeId] = useState<string | undefined>()
  const badgeEmployee = useMemo(() => employees.find((e) => e.id === badgeId), [employees, badgeId])
  const [faceId, setFaceId] = useState<string | undefined>()
  const faceEmployee = useMemo(() => employees.find((e) => e.id === faceId), [employees, faceId])
  const faceInPlan = useFeature('face')
  const canEnrollFaces = faceInPlan && can('biometrics.manage')

  const scheduleById = useMemo(() => new Map(schedules.map((s) => [s.id, s])), [schedules])
  const branchById = useMemo(() => new Map(allBranches.map((b) => [b.id, b])), [allBranches])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return employees
      .filter((e) => (branch === 'all' ? true : e.branchId === branch))
      .filter((e) => (department === 'all' ? true : e.department === department))
      .filter((e) => (position === 'all' ? true : e.position === position))
      .filter((e) => (status === 'all' ? true : e.status === status))
      .filter((e) =>
        q
          ? [e.fullName, e.employeeNumber, e.rfc ?? '', e.position, e.department]
              .join(' ')
              .toLowerCase()
              .includes(q)
          : true,
      )
      .sort((a, b) => a.employeeNumber.localeCompare(b.employeeNumber))
  }, [employees, query, branch, department, position, status])

  const handlePrintBadges = async () => {
    const list = filtered.filter((e) => e.status === 'active')
    const result = await printCredentials(list, company.name)
    if (result === 'blocked') toast.error('No se pudo abrir la impresión', 'Permite las ventanas emergentes para este sitio.')
    else if (result === 'empty') toast.info('Sin gafetes', 'Ningún empleado de la lista tiene códigos activos.')
    else toast.success('Gafetes listos', `${list.length} ${list.length === 1 ? 'gafete' : 'gafetes'} para imprimir (tamaño tarjeta).`)
  }

  const handleDownloadBadges = async () => {
    try {
      const count = await downloadCredentials(filtered.filter((e) => e.status === 'active'), company.name)
      if (count === 0) toast.info('Sin gafetes', 'Ningún empleado de la lista tiene códigos activos.')
      else toast.success('PDF descargado', `${count} ${count === 1 ? 'gafete' : 'gafetes'} en tamaño tarjeta.`)
    } catch (e) {
      toast.error('No se pudo descargar', e instanceof Error ? e.message : undefined)
    }
  }

  const handleExport = () => {
    const payload = buildWorkbookPayload(
      'Empleados',
      [
        { key: 'number', header: 'Número' },
        { key: 'name', header: 'Empleado' },
        { key: 'rfc', header: 'RFC' },
        { key: 'position', header: 'Puesto' },
        { key: 'department', header: 'Departamento' },
        { key: 'branch', header: 'Sucursal' },
        { key: 'schedule', header: 'Horario' },
        { key: 'status', header: 'Estado' },
      ],
      filtered.map((e) => ({
        number: e.employeeNumber,
        name: e.fullName,
        rfc: e.rfc ?? '',
        position: e.position,
        department: e.department,
        branch: branchById.get(e.branchId)?.name ?? '—',
        schedule: scheduleById.get(e.scheduleId)?.name ?? '—',
        status: e.status === 'active' ? 'Activo' : 'Inactivo',
      })),
    )
    downloadCSV(payload, 'nexotime-empleados')
    toast.success('Exportación lista', `${filtered.length} empleados en CSV`)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Empleados"
        description={
          limit
            ? `${taken} de ${limit} empleados activos de tu plan.${taken >= limit ? ' Ya no quedan lugares.' : ''}`
            : 'Gestiona la información y asistencia de tu equipo.'
        }
        actions={
          <>
            <Button variant="secondary" onClick={handlePrintBadges}>
              <Printer className="h-4 w-4" />
              Imprimir gafetes
            </Button>
            <Button variant="secondary" onClick={handleDownloadBadges}>
              <Download className="h-4 w-4" />
              Descargar gafetes
            </Button>
            <Button variant="secondary" onClick={handleExport}>
              <Download className="h-4 w-4" />
              Exportar
            </Button>
            {can('employees.create') ? (
              <Button variant="secondary" onClick={() => setImportOpen(true)}>
                <Upload className="h-4 w-4" />
                Importar
              </Button>
            ) : null}
            {can('employees.create') ? (
              <Button onClick={() => setAddOpen(true)}>
                <UserPlus className="h-4 w-4" />
                Nuevo empleado
              </Button>
            ) : null}
          </>
        }
      />

      {isLive && can('employees.edit') && legacy.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3">
          <p className="text-sm">
            <b className="font-semibold">{legacy.length} {legacy.length === 1 ? 'empleado tiene' : 'empleados tienen'} un código QR antiguo</b>
            , fácil de adivinar. Regénéralos por códigos aleatorios y vuelve a imprimir sus gafetes.
          </p>
          <Button variant="secondary" size="sm" onClick={() => setLegacyOpen(true)}>
            Regenerar códigos
          </Button>
        </div>
      ) : null}

      <Card className="p-4">
        <div className="flex flex-col gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por nombre, número, RFC, puesto o departamento"
              className="pl-9"
            />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Select
              value={branch}
              onValueChange={setBranch}
              options={[
                { value: 'all', label: 'Todas las sucursales' },
                ...allBranches.map((b) => ({ value: b.id, label: b.name })),
              ]}
            />
            <Select
              value={department}
              onValueChange={setDepartment}
              options={[
                { value: 'all', label: 'Todos los departamentos' },
                ...departmentList.map((d) => ({ value: d, label: d })),
              ]}
            />
            <Select
              value={position}
              onValueChange={setPosition}
              options={[
                { value: 'all', label: 'Todos los puestos' },
                ...positionList.map((p) => ({ value: p, label: p })),
              ]}
            />
            <Select
              value={status}
              onValueChange={setStatus}
              options={[
                { value: 'all', label: 'Todos los estados' },
                { value: 'active', label: 'Activo' },
                { value: 'inactive', label: 'Inactivo' },
              ]}
            />
          </div>
        </div>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Sin resultados"
          description="Ajusta los filtros o registra un nuevo empleado."
        />
      ) : (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Empleado</TableHead>
                <TableHead className="hidden 2xl:table-cell">Número</TableHead>
                <TableHead>Puesto</TableHead>
                <TableHead className="hidden 2xl:table-cell">Departamento</TableHead>
                <TableHead className="hidden xl:table-cell">Sucursal</TableHead>
                <TableHead className="hidden 2xl:table-cell">Horario</TableHead>
                <TableHead className="hidden sm:table-cell">Rostro</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="w-20" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((e) => {
                const schedule = scheduleById.get(e.scheduleId)
                const workday = schedule && weekDays(schedule, today).find((d) => d.enabled)
                return (
                  <TableRow
                    key={e.id}
                    className="cursor-pointer"
                    onClick={() => navigate(`/empleados/${e.id}`)}
                  >
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <Avatar name={e.fullName} size="sm" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium leading-tight">{e.fullName}</p>
                          {/* Number under the name until it has its own column (and its own line on a phone card). */}
                          <p className="hidden text-xs font-semibold tabular-nums text-muted-foreground md:block 2xl:hidden">
                            {e.employeeNumber}
                          </p>
                          <p className="hidden max-w-[200px] truncate text-xs text-muted-foreground 2xl:block">{e.email}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="hidden text-sm tabular-nums text-muted-foreground 2xl:table-cell">
                      {e.employeeNumber}
                    </TableCell>
                    <TableCell className="text-sm">
                      {e.position}
                      <span className="hidden text-xs text-muted-foreground md:block 2xl:hidden">{e.department}</span>
                    </TableCell>
                    <TableCell className="hidden text-sm 2xl:table-cell">{e.department}</TableCell>
                    <TableCell className="hidden text-sm xl:table-cell">
                      {branchById.get(e.branchId)?.name}
                    </TableCell>
                    <TableCell className="hidden max-w-[120px] text-sm text-muted-foreground 2xl:table-cell">
                      {workday
                        ? `${formatTime12(workday.entry)} - ${formatTime12(workday.exit)}`
                        : '—'}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell" onClick={(ev) => ev.stopPropagation()}>
                      <FaceSamples
                        count={faceSampleCount(e)}
                        outdated={faceNeedsReenroll(e)}
                        onClick={canEnrollFaces && e.status === 'active' ? () => setFaceId(e.id) : undefined}
                      />
                      {(() => {
                        const face = e.identifications.find((i) => i.method === 'face' && i.descriptors?.length)
                        if (!face?.selfEnrolled) return null
                        const when = face.consentAt
                          ? new Date(face.consentAt).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })
                          : null
                        return (
                          <span
                            className="mt-1 block text-[11px] text-muted-foreground"
                            title={`Lo registró el empleado desde su celular${when ? `; aceptó el consentimiento el ${when}` : ''}`}
                          >
                            Desde su celular
                          </span>
                        )
                      })()}
                    </TableCell>
                    <TableCell>
                      <EmployeeStatusBadge status={e.status} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap" onClick={(ev) => ev.stopPropagation()}>
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Gafete con QR"
                        aria-label={`Gafete con QR de ${e.fullName}`}
                        onClick={() => setBadgeId(e.id)}
                      >
                        <QrCode className="h-4 w-4" />
                      </Button>
                      <Dropdown
                        trigger={
                          <Button variant="ghost" size="icon">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        }
                      >
                        <DropdownItem onSelect={() => navigate(`/empleados/${e.id}`)}>
                          Ver perfil
                        </DropdownItem>
                        {can('employees.edit') ? (
                          <DropdownItem onSelect={() => setEditing(e)}>Editar</DropdownItem>
                        ) : null}
                        {can('employees.edit') && e.status === 'active' ? (
                          <DropdownItem onSelect={() => void copyEmployeeLink(company, e)}>Copiar link para empleado {e.firstName}</DropdownItem>
                        ) : null}
                        <DropdownItem
                          onSelect={() => navigate(`/empleados/${e.id}?tab=asistencia`)}
                        >
                          Ver asistencia
                        </DropdownItem>
                        {can('employees.edit') ? (
                          <DropdownItem
                            destructive={e.status === 'active'}
                            onSelect={() => {
                              try {
                                toggleStatus(e.id, currentUser)
                              } catch (err) {
                                toast.error('No se pudo cambiar', err instanceof Error ? err.message : undefined)
                                return
                              }
                              toast.success(
                                e.status === 'active' ? 'Empleado desactivado' : 'Empleado reactivado',
                                e.fullName,
                              )
                            }}
                          >
                            {e.status === 'active' ? 'Desactivar' : 'Reactivar'}
                          </DropdownItem>
                        ) : null}
                      </Dropdown>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </Card>
      )}

      <p className="text-xs text-muted-foreground">
        {filtered.length} de {employees.length} empleados · Las muestras faciales se guardan en cada reloj checador: el
        rostro se reconoce aunque se vaya el Internet.
      </p>

      <EmployeeFormDialog
        open={addOpen || (askedNew && can('employees.create'))}
        onOpenChange={(next) => {
          setAddOpen(next)
          if (!next && askedNew) setParams({}, { replace: true })
        }}
      />
      <EmployeeFormDialog
        open={!!editing}
        onOpenChange={(o) => !o && setEditing(undefined)}
        employee={editing}
      />
      <ConfirmDialog
        open={legacyOpen}
        onOpenChange={setLegacyOpen}
        title="Regenerar códigos antiguos"
        description={`Se crearán códigos QR y de barras nuevos para ${legacy.length} ${legacy.length === 1 ? 'empleado' : 'empleados'}. Los gafetes impresos con los códigos anteriores dejarán de funcionar; imprime los nuevos desde «Imprimir gafetes».`}
        confirmLabel="Regenerar"
        onConfirm={() => {
          for (const e of legacy) regenerate(e.id, currentUser)
          toast.success('Códigos regenerados', 'Imprime los gafetes nuevos desde «Imprimir gafetes».')
          setLegacyOpen(false)
        }}
      />
      <ImportEmployeesDialog open={importOpen} onOpenChange={setImportOpen} />
      {faceEmployee ? (
        <FaceEnrollDialog open onOpenChange={(o) => !o && setFaceId(undefined)} employee={faceEmployee} />
      ) : null}
      {badgeEmployee ? (
        <QrPreviewDialog
          open
          onOpenChange={(o) => !o && setBadgeId(undefined)}
          employee={badgeEmployee}
        />
      ) : null}
    </div>
  )
}
