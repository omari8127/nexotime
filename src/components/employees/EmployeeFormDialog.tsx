import { useEffect, useMemo, useState } from 'react'
import { QrCode, Barcode, ScanFace, UserRound, KeyRound, MapPinned, Smartphone } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Avatar } from '@/components/ui/misc'
import { Badge } from '@/components/ui/badge'
import { toast } from '@/components/ui/toast'
import { useNavigate } from 'react-router-dom'
import { useDataStore } from '@/store/dataStore'
import { useScopedData } from '@/hooks/useScopedData'
import { useToday } from '@/hooks/useToday'
import { generateBarcodeValue, generateQrValue, takenBarcodes } from '@/lib/credentials'
import { pinProblem } from '@/lib/pin'
import { freeSlots, limitMessage } from '@/lib/employeeLimit'
import { normalizeRfc } from '@/lib/importNormalize'
import { faceSampleState } from '@/lib/face'
import { SelectWithCustom } from '@/components/shared/SelectWithCustom'
import { DEPARTMENTS, POSITIONS } from '@/data/catalog'
import type { Employee, IdentificationMethod } from '@/types'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  employee?: Employee
  onSaved?: (employee: Employee) => void
}

const METHOD_LABELS: Partial<Record<IdentificationMethod, { label: string; Icon: typeof QrCode; soon?: boolean }>> = {
  face: { label: 'Reconocimiento facial', Icon: ScanFace },
  qr: { label: 'Código QR', Icon: QrCode },
  barcode: { label: 'Código de barras', Icon: Barcode },
  employee_number: { label: 'Número de empleado', Icon: UserRound },
  pin: { label: 'PIN', Icon: KeyRound },
}

const SECTION = 'space-y-4 rounded-xl border border-border bg-secondary/30 p-4'
const SECTION_TITLE = 'text-sm font-semibold text-foreground'

export function EmployeeFormDialog({ open, onOpenChange, employee, onSaved }: Props) {
  const { allBranches, schedules } = useScopedData()
  const employees = useDataStore((s) => s.employees)
  const addEmployee = useDataStore((s) => s.addEmployee)
  const updateEmployee = useDataStore((s) => s.updateEmployee)
  const currentUser = useDataStore((s) => s.currentUser)
  const navigate = useNavigate()
  // A new company may not have them yet, and an employee needs both.
  const noBranch = allBranches.length === 0
  const noSchedule = schedules.length === 0
  // The places the company paid for: only a new or reactivated employee takes one.
  const limit = useDataStore((s) => s.company.employeeLimit)
  const full = !!limit && freeSlots(limit, employees) === 0 && employee?.status !== 'active'
  const goCreate = (to: string) => {
    onOpenChange(false)
    navigate(to)
  }
  const today = useToday()

  const positionOptions = useMemo(
    () => [...new Set([...POSITIONS, ...employees.map((e) => e.position).filter(Boolean)])],
    [employees],
  )
  const departmentOptions = useMemo(
    () => [...new Set([...DEPARTMENTS, ...employees.map((e) => e.department).filter(Boolean)])],
    [employees],
  )

  const nextNumber = useMemo(() => {
    const max = employees.reduce((m, e) => {
      const n = Number(e.employeeNumber.replace(/\D/g, ''))
      return Number.isFinite(n) ? Math.max(m, n) : m
    }, 0)
    return `EMP-${String(max + 1).padStart(3, '0')}`
  }, [employees])

  const [form, setForm] = useState(() => blank(nextNumber, today, allBranches[0]?.id, schedules[0]?.id))
  const [methods, setMethods] = useState<Record<IdentificationMethod, boolean>>({
    face: false,
    qr: true,
    barcode: false,
    employee_number: true,
    pin: true,
  })

  useEffect(() => {
    if (!open) return
    if (employee) {
      setForm({
        employeeNumber: employee.employeeNumber,
        firstName: employee.firstName,
        lastNamePaternal: employee.lastNamePaternal,
        lastNameMaternal: employee.lastNameMaternal ?? '',
        phone: employee.phone ?? '',
        email: employee.email ?? '',
        position: employee.position,
        department: employee.department,
        branchId: employee.branchId,
        hireDate: employee.hireDate,
        status: employee.status,
        scheduleId: employee.scheduleId,
        pin: employee.pin ?? '',
        rfc: employee.rfc ?? '',
        remotePunch: !!employee.remotePunch,
        portalPunch: employee.portalPunch !== false,
        curp: employee.curp ?? '',
        address: employee.address ?? '',
        emergencyName: employee.emergencyContact?.name ?? '',
        emergencyPhone: employee.emergencyContact?.phone ?? '',
      })
      setMethods({
        face: !!employee.identifications.find((i) => i.method === 'face')?.enabled,
        qr: !!employee.identifications.find((i) => i.method === 'qr')?.enabled,
        barcode: !!employee.identifications.find((i) => i.method === 'barcode')?.enabled,
        employee_number: true,
        pin: !!employee.identifications.find((i) => i.method === 'pin')?.enabled,
      })
    } else {
      setForm(blank(nextNumber, today, allBranches[0]?.id, schedules[0]?.id))
    }
  }, [open, employee, nextNumber, today, allBranches, schedules])

  const hasFace = !!employee && faceSampleState(employee).usable > 0

  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }))

  // Only a PIN being set now: someone who already had an easy one can still have the rest of their data edited.
  const typedPin = form.pin.trim()
  const easyPin = typedPin.length === 4 && typedPin !== (employee?.pin ?? '') ? pinProblem(typedPin, form.employeeNumber) : null

  const canSave =
    form.firstName.trim() && form.lastNamePaternal.trim() && form.branchId && form.scheduleId

  const handleSave = () => {
    if (!canSave) {
      toast.error(
        'Faltan datos',
        noBranch || noSchedule
          ? `Primero crea ${[noBranch ? 'una sucursal' : '', noSchedule ? 'un horario' : ''].filter(Boolean).join(' y ')}.`
          : 'Nombre, apellido paterno, sucursal y horario son obligatorios.',
      )
      return
    }
    if (methods.pin && !/^\d{4}$/.test(form.pin.trim())) {
      toast.error('PIN inválido', 'El PIN debe tener exactamente 4 dígitos (o desactiva el método PIN).')
      return
    }
    if (methods.pin && easyPin) {
      toast.error('PIN muy fácil', easyPin)
      return
    }
    const rfc = form.rfc.trim() ? normalizeRfc(form.rfc) : undefined
    if (rfc === null) {
      toast.error('RFC inválido', 'El RFC debe tener 12 o 13 caracteres, por ejemplo PELJ900115AB1 (o déjalo vacío).')
      return
    }
    // Codes are generated once and kept on later edits — re-saving an employee must
    // never invalidate a badge that was already printed.
    const existingQr = employee?.identifications.find((i) => i.method === 'qr')?.value
    const qrValue = existingQr ?? generateQrValue()
    const existingBar = employee?.identifications.find((i) => i.method === 'barcode')?.value
    const barValue = existingBar ?? generateBarcodeValue(takenBarcodes(employees))
    const existingFace = employee?.identifications.find((i) => i.method === 'face')
    const identifications = (Object.keys(methods) as IdentificationMethod[]).map((method) => {
      if (method === 'face') {
        // Face samples come from the enrollment dialog; here only on/off can change.
        return existingFace?.descriptors?.length
          ? { ...existingFace, enabled: methods.face }
          : { method, enabled: false }
      }
      return {
        method,
        enabled: methods[method],
        value: method === 'qr' ? qrValue : method === 'barcode' ? barValue : undefined,
      }
    })

    const payload = {
      branchId: form.branchId,
      employeeNumber: form.employeeNumber,
      firstName: form.firstName.trim(),
      lastNamePaternal: form.lastNamePaternal.trim(),
      lastNameMaternal: form.lastNameMaternal.trim() || undefined,
      position: form.position,
      department: form.department,
      email: form.email.trim() || undefined,
      phone: form.phone.trim() || undefined,
      hireDate: form.hireDate,
      status: form.status,
      scheduleId: form.scheduleId,
      identifications,
      pin: form.pin.trim() || undefined,
      // '' (not undefined) when an existing RFC is erased, so the change reaches the database.
      rfc: rfc ?? (employee?.rfc ? '' : undefined),
      // Only sent when it is on or being turned off (a database without migration 013 has no such column).
      remotePunch: form.remotePunch || employee?.remotePunch ? form.remotePunch : undefined,
      // New employees start without it (the database default); only a change is sent, so a database that has not
      // run migration 023 yet keeps saving employees.
      portalPunch: form.portalPunch !== (employee ? employee.portalPunch !== false : false) ? form.portalPunch : undefined,
      curp: form.curp.trim() || undefined,
      address: form.address.trim() || undefined,
      emergencyContact: form.emergencyName.trim()
        ? {
            name: form.emergencyName.trim(),
            relationship: 'Contacto de emergencia',
            phone: form.emergencyPhone.trim(),
          }
        : undefined,
    }

    if (full && payload.status === 'active') {
      toast.error('Ya no hay lugares en tu plan', limitMessage(limit!))
      return
    }
    if (employee) {
      updateEmployee(employee.id, payload, currentUser)
      toast.success('Empleado actualizado', `${payload.firstName} ${payload.lastNamePaternal}`)
      onSaved?.({ ...employee, ...payload, fullName: `${payload.firstName} ${payload.lastNamePaternal}` } as Employee)
    } else {
      const created = addEmployee(payload, currentUser)
      toast.success('Empleado creado', `${created.fullName} · ${created.employeeNumber}`)
      onSaved?.(created)
    }
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{employee ? 'Editar empleado' : 'Nuevo empleado'}</DialogTitle>
          <DialogDescription>
            {employee
              ? 'Actualiza la información del colaborador. Los cambios quedan registrados en auditoría.'
              : 'Registra un nuevo colaborador y define cómo registrará su asistencia.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {full && !employee ? (
            <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm font-semibold text-destructive">
              {limitMessage(limit!)} También puedes desactivar a alguien que ya no trabaje contigo.
            </p>
          ) : null}
          {noBranch || noSchedule ? (
            <div role="alert" className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3">
              <p className="text-sm font-semibold text-destructive">Antes de registrar empleados te falta:</p>
              <div className="flex flex-wrap gap-2">
                {noBranch ? (
                  <Button size="sm" variant="destructive" onClick={() => goCreate('/sucursales?nuevo=1')}>
                    Crear sucursal
                  </Button>
                ) : null}
                {noSchedule ? (
                  <Button size="sm" variant="destructive" onClick={() => goCreate('/horarios?nuevo=1')}>
                    Crear horario
                  </Button>
                ) : null}
              </div>
              <p className="text-xs text-muted-foreground">Toma un minuto. Luego vuelve a «Nuevo empleado».</p>
            </div>
          ) : null}

          {/* Información personal */}
          <div className={SECTION}>
            <p className={SECTION_TITLE}>Información personal</p>
            <div className="flex items-center gap-4">
              <Avatar
                name={`${form.firstName} ${form.lastNamePaternal}`.trim() || 'Nuevo empleado'}
                size="xl"
              />
              <div className="text-xs text-muted-foreground">
                La foto se sincroniza desde el reloj checador la primera vez que el empleado registra
                su rostro. Por ahora se usa un avatar con iniciales.
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Número de empleado">
                <Input value={form.employeeNumber} onChange={(e) => set({ employeeNumber: e.target.value })} />
              </Field>
              <Field label="RFC">
                <Input
                  value={form.rfc}
                  maxLength={13}
                  onChange={(e) => set({ rfc: e.target.value.toUpperCase() })}
                  placeholder="Se imprime en el gafete"
                />
              </Field>
              <Field label="Nombre(s)" required>
                <Input value={form.firstName} onChange={(e) => set({ firstName: e.target.value })} />
              </Field>
              <Field label="Apellido paterno" required>
                <Input
                  value={form.lastNamePaternal}
                  onChange={(e) => set({ lastNamePaternal: e.target.value })}
                />
              </Field>
              <Field label="Apellido materno">
                <Input
                  value={form.lastNameMaternal}
                  onChange={(e) => set({ lastNameMaternal: e.target.value })}
                />
              </Field>
              <Field label="Teléfono">
                <Input value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
              </Field>
              <Field label="Correo electrónico">
                <Input
                  type="email"
                  value={form.email}
                  onChange={(e) => set({ email: e.target.value })}
                />
              </Field>
            </div>
          </div>

          {/* Información laboral */}
          <div className={SECTION}>
            <p className={SECTION_TITLE}>Información laboral</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Puesto">
                <SelectWithCustom
                  value={form.position}
                  onChange={(v) => set({ position: v })}
                  options={positionOptions}
                  placeholder="Escribe el puesto"
                />
              </Field>
              <Field label="Departamento">
                <SelectWithCustom
                  value={form.department}
                  onChange={(v) => set({ department: v })}
                  options={departmentOptions}
                  placeholder="Escribe el departamento"
                />
              </Field>
              <Field label="Sucursal" required missing={noBranch ? 'Aún no tienes sucursales.' : undefined}>
                <Select
                  className={noBranch ? 'border-destructive' : undefined}
                  value={form.branchId}
                  onValueChange={(v) => set({ branchId: v })}
                  options={allBranches.map((b) => ({ value: b.id, label: b.name }))}
                />
              </Field>
              <Field label="Fecha de ingreso">
                <Input
                  type="date"
                  value={form.hireDate}
                  onChange={(e) => set({ hireDate: e.target.value })}
                />
              </Field>
              <Field label="Estado">
                <Select
                  value={form.status}
                  onValueChange={(v) => set({ status: v as Employee['status'] })}
                  options={[
                    { value: 'active', label: 'Activo' },
                    { value: 'inactive', label: 'Inactivo' },
                  ]}
                />
              </Field>
            </div>
          </div>

          {/* Horario */}
          <div className={SECTION}>
            <p className={SECTION_TITLE}>Horario</p>
            <Field label="Asignar horario" required missing={noSchedule ? 'Aún no tienes horarios.' : undefined}>
              <Select
                className={noSchedule ? 'border-destructive' : undefined}
                value={form.scheduleId}
                onValueChange={(v) => set({ scheduleId: v })}
                options={schedules.map((s) => ({
                  value: s.id,
                  label: `${s.name} · ${s.weeklyTargetHours} h/semana`,
                }))}
              />
            </Field>
            <p className="text-xs text-muted-foreground">
              ¿Necesitas una jornada distinta? Crea un horario personalizado desde{' '}
              <span className="font-medium text-foreground">Horarios → Nuevo horario</span> y
              asígnalo aquí.
            </p>
          </div>

          {/* Identificación */}
          <div className={SECTION}>
            <p className={SECTION_TITLE}>Métodos de identificación</p>
            <div className="space-y-2">
              {(Object.keys(METHOD_LABELS) as IdentificationMethod[]).map((method) => {
                const meta = METHOD_LABELS[method]!
                return (
                  <div
                    key={method}
                    className="flex items-center justify-between rounded-lg border border-border bg-card px-3 py-2"
                  >
                    <div className="flex items-center gap-2.5">
                      <meta.Icon className="h-4 w-4 text-muted-foreground" />
                      <span className="text-sm font-medium">{meta.label}</span>
                      {meta.soon ? <Badge variant="muted">Próximamente</Badge> : null}
                      {method === 'face' && !hasFace ? (
                        <span className="text-xs text-muted-foreground">Se registra desde el perfil</span>
                      ) : null}
                    </div>
                    <Switch
                      checked={method === 'face' ? hasFace && methods.face : methods[method]}
                      disabled={meta.soon || method === 'employee_number' || (method === 'face' && !hasFace)}
                      onCheckedChange={(v) => setMethods((m) => ({ ...m, [method]: v }))}
                    />
                  </div>
                )
              })}
            </div>
            {methods.pin ? (
              <Field label="PIN (4 dígitos)">
                <Input
                  inputMode="numeric"
                  maxLength={4}
                  value={form.pin}
                  onChange={(e) => set({ pin: e.target.value.replace(/\D/g, '') })}
                  placeholder="Ej. 4820"
                  className="max-w-[140px]"
                />
                {easyPin ? <p className="mt-1 text-xs font-medium text-rose-600">{easyPin}</p> : null}
              </Field>
            ) : null}
          </div>

          {/* Checar desde el celular */}
          <div className={SECTION}>
            <p className={SECTION_TITLE}>Checar desde el celular</p>
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2.5">
              <div className="flex items-start gap-2.5">
                <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <div>
                  <p className="text-sm font-medium">Puede checar desde su celular</p>
                  <p className="text-xs text-muted-foreground">
                    Apagado, solo checa en el reloj checador de su sucursal: aunque entre al portal con su PIN, no
                    puede registrar entradas ni salidas desde su casa. Sí ve sus registros y puede pedir vacaciones.
                  </p>
                </div>
              </div>
              <Switch
                checked={form.portalPunch}
                onCheckedChange={(v) => set(v ? { portalPunch: true } : { portalPunch: false, remotePunch: false })}
              />
            </div>
            {form.portalPunch ? (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2.5">
              <div className="flex items-start gap-2.5">
                <MapPinned className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <div>
                  <p className="text-sm font-medium">Puede checar desde cualquier lugar</p>
                  <p className="text-xs text-muted-foreground">
                    Para home office, vendedores o choferes. Apagado, desde el celular solo puede checar cerca de su
                    sucursal. Su ubicación real se guarda siempre.
                  </p>
                </div>
              </div>
              <Switch checked={form.remotePunch} onCheckedChange={(v) => set({ remotePunch: v })} />
            </div>
            ) : null}
          </div>

          {/* Adicional */}
          <details className="rounded-xl border border-border bg-secondary/30 p-4">
            <summary className="cursor-pointer text-sm font-semibold text-foreground">
              Información adicional <span className="font-normal text-muted-foreground">(opcional)</span>
            </summary>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Field label="CURP">
                <Input value={form.curp} onChange={(e) => set({ curp: e.target.value.toUpperCase() })} />
              </Field>
              <Field label="Dirección">
                <Input value={form.address} onChange={(e) => set({ address: e.target.value })} />
              </Field>
              <Field label="Contacto de emergencia">
                <Input
                  value={form.emergencyName}
                  onChange={(e) => set({ emergencyName: e.target.value })}
                />
              </Field>
              <Field label="Teléfono de emergencia">
                <Input
                  value={form.emergencyPhone}
                  onChange={(e) => set({ emergencyPhone: e.target.value })}
                />
              </Field>
            </div>
          </details>
        </div>

        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={handleSave}>{employee ? 'Guardar cambios' : 'Crear empleado'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Field({
  label,
  required,
  missing,
  children,
}: {
  label: string
  required?: boolean
  /** Why it cannot be filled yet, shown in red under the field. */
  missing?: string
  children: React.ReactNode
}) {
  return (
    <div className="space-y-1.5">
      <Label>
        {label}
        {required ? <span className="text-destructive"> *</span> : null}
      </Label>
      {children}
      {missing ? <p className="text-xs font-medium text-destructive">{missing}</p> : null}
    </div>
  )
}

function blank(employeeNumber: string, hireDate: string, branchId?: string, scheduleId?: string) {
  return {
    employeeNumber,
    firstName: '',
    lastNamePaternal: '',
    lastNameMaternal: '',
    phone: '',
    email: '',
    position: POSITIONS[4] as string,
    department: DEPARTMENTS[2] as string,
    branchId: branchId ?? '',
    hireDate,
    status: 'active' as Employee['status'],
    scheduleId: scheduleId ?? '',
    pin: '',
    rfc: '',
    remotePunch: false,
    portalPunch: false,
    curp: '',
    address: '',
    emergencyName: '',
    emergencyPhone: '',
  }
}
