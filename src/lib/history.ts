/**
 * The change history that the database writes by itself (migration 032): how each row reads on screen
 * and in the file the auditor takes home.
 */
export interface HistoryRow {
  seq: number
  table_name: string
  operation: 'insert' | 'update' | 'delete' | 'login'
  label: string | null
  actor_name: string
  actor_role: string
  ip: string | null
  changed_at: string
  old_data: Record<string, unknown> | null
  new_data: Record<string, unknown> | null
  hash: string
}

export const HISTORY_TABLES: Record<string, string> = {
  attendance_records: 'Asistencia',
  attendance_photos: 'Foto de verificación',
  employees: 'Empleado',
  schedules: 'Horario',
  branches: 'Sucursal',
  companies: 'Empresa',
  profiles: 'Usuario',
  incidencias: 'Incidencia',
  correction_requests: 'Solicitud de corrección',
  devices: 'Dispositivo',
  payroll_periods: 'Cierre de periodo',
  payments: 'Pago',
  employee_portal_sessions: 'Portal del empleado',
}

const OPERATIONS: Record<HistoryRow['operation'], string> = {
  insert: 'Alta',
  update: 'Cambio',
  delete: 'Baja',
  login: 'Entró',
}

export const operationLabel = (op: HistoryRow['operation']) => OPERATIONS[op] ?? op

const FIELDS: Record<string, string> = {
  punches: 'Movimientos',
  status: 'Estado',
  worked_minutes: 'Minutos trabajados',
  scheduled_minutes: 'Minutos programados',
  late_minutes: 'Retardo (min)',
  overtime_minutes: 'Extra (min)',
  missing_minutes: 'Faltantes (min)',
  note: 'Nota',
  date: 'Fecha',
  full_name: 'Nombre completo',
  first_name: 'Nombre',
  last_name_paternal: 'Apellido paterno',
  last_name_maternal: 'Apellido materno',
  employee_number: 'Número de empleado',
  position: 'Puesto',
  department: 'Departamento',
  email: 'Correo',
  phone: 'Teléfono',
  rfc: 'RFC',
  curp: 'CURP',
  address: 'Domicilio',
  emergency_contact: 'Contacto de emergencia',
  pin: 'PIN',
  identifications: 'Datos biométricos y credenciales',
  schedule_id: 'Horario',
  branch_id: 'Sucursal',
  hire_date: 'Fecha de ingreso',
  portal_punch: 'Checa desde el celular',
  remote_punch: 'Trabajo remoto',
  name: 'Nombre',
  days: 'Días y horas',
  weekly_target_hours: 'Horas semanales',
  role: 'Rol',
  active: 'Activo',
  branch_ids: 'Sucursales permitidas',
  departments: 'Departamentos permitidos',
  attendance_settings: 'Reglas de asistencia',
  timezone: 'Zona horaria',
  plan: 'Plan',
  subscription_status: 'Suscripción',
  current_period_end: 'Pagado hasta',
  employee_limit: 'Límite de empleados',
  from_date: 'Desde',
  to_date: 'Hasta',
  type: 'Tipo',
  reason: 'Motivo',
  review_note: 'Nota de revisión',
  reviewed_by_name: 'Revisó',
  requested_time: 'Hora solicitada',
  previous_time: 'Hora anterior',
  reopened_at: 'Reabierto',
}

/** Internal identifiers say nothing to a person. */
const HIDDEN = new Set([
  'id', 'company_id', 'created_at', 'updated_at', 'employee_id', 'requested_by_id', 'reviewed_by_id', 'pin_changed_at',
])

const PUNCHES: Record<string, string> = { entry: 'Entrada', lunch_out: 'Salida a comida', lunch_in: 'Regreso', exit: 'Salida' }

/** Values the database keeps in English. */
const WORDS: Record<string, string> = {
  present: 'Presente', late: 'Retardo', absent: 'Falta', incomplete: 'Incompleto', overtime: 'Tiempo extra', rest: 'Descanso',
  pending: 'Pendiente', approved: 'Aprobada', rejected: 'Rechazada', corrected: 'Corregida', cancelled: 'Cancelada',
  active: 'Activo', inactive: 'Inactivo',
  owner: 'Propietario', admin: 'Administrador', hr: 'Recursos Humanos', supervisor: 'Supervisor', employee: 'Empleado', kiosk: 'Reloj checador',
}

export function formatHistoryValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (key === 'punches' && Array.isArray(value)) {
    return (
      value
        .map((p: { type?: string; time?: string }) => `${PUNCHES[p.type ?? ''] ?? p.type} ${p.time ?? ''}`.trim())
        .join(', ') || '—'
    )
  }
  if ((key === 'status' || key === 'role') && typeof value === 'string') return WORDS[value] ?? value
  if (typeof value === 'boolean') return value ? 'Sí' : 'No'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

export interface HistoryChange {
  field: string
  before: string
  after: string
}

/** What changed, field by field. Additions and removals list what the row had. */
export function historyChanges(row: HistoryRow): HistoryChange[] {
  const keys = Object.keys({ ...row.old_data, ...row.new_data }).filter((k) => !HIDDEN.has(k))
  return keys
    .map((k) => ({
      field: FIELDS[k] ?? k,
      before: formatHistoryValue(k, row.old_data?.[k]),
      after: formatHistoryValue(k, row.new_data?.[k]),
    }))
    // A secret reads "(oculto)" on both sides: the row is there to say that it changed.
    .filter((c) => c.before !== '—' || c.after !== '—')
}
