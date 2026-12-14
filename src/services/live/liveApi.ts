/**
 * Every network call this app makes to the real backend lives here. Nothing
 * outside `src/services/live` and `src/store/dataStore.ts` should import
 * `@/lib/supabaseClient` directly — that keeps the swap-in seam narrow.
 */
import { panelSession } from '@/lib/sessionKeep'
import { packDays } from '@/lib/rotation'
import { getLocalPhoto, removeLocalPhoto } from '@/services/evidence/localPhotos'
import type { AttendancePhoto } from '@/lib/photoEvidence'
import { createClient } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabaseClient'
import { friendlyAuthError } from '@/lib/passwordReset'
import { EMAIL_LANDING_PATH, emailChangeError } from '@/lib/emailChange'
import { clearSnapshot, saveSnapshot } from '@/services/live/snapshot'
import type { CompanyVersion } from '@/lib/clockRefresh'
import type {
  AttendanceRecord,
  AuditLog,
  Branch,
  Company,
  CorrectionRequest,
  Device,
  Employee,
  Incidencia,
  Payment,
  PayrollEmployeeRow,
  PayrollPeriod,
  PayrollTotals,
  RoleKey,
  Schedule,
  User,
} from '@/types'
import {
  attendanceFromRow,
  attendanceToRow,
  auditFromRow,
  auditToRow,
  branchFromRow,
  branchToPatch,
  branchToRow,
  companyFromRow,
  companyToRow,
  correctionFromRow,
  correctionToRow,
  deviceFromRow,
  deviceToRow,
  employeeFromRow,
  employeeToRow,
  incidenciaFromRow,
  incidenciaToRow,
  paymentFromRow,
  payrollPeriodFromRow,
  profileFromRow,
  profileToPatch,
  scheduleFromRow,
  scheduleToRow,
} from '@/services/live/mappers'
import type { HistoryRow } from '@/lib/history'

function client() {
  if (!supabase) throw new Error('Supabase no está configurado (faltan VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).')
  return supabase
}

/** Throws with a readable message if a Supabase call returned an error. */
function check<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message)
  return result.data
}

/* ---------------------------------------------------------------------------
 * Auth + tenant bootstrap
 * ------------------------------------------------------------------------- */

export interface LiveBundle {
  company: Company
  branches: Branch[]
  schedules: Schedule[]
  users: User[]
  employees: Employee[]
  devices: Device[]
  attendance: AttendanceRecord[]
  audit: AuditLog[]
  incidencias: Incidencia[]
  corrections: CorrectionRequest[]
  payments: Payment[]
  /** Cierres de periodo (migración 016). Ausente en copias guardadas antes de existir. */
  payrollPeriods?: PayrollPeriod[]
  currentUser: User
}

export async function signUpCompany(input: {
  companyName: string
  ownerName: string
  email: string
  password: string
  /** Version of the terms / privacy notice the person ticked "acepto" for (kept as proof of consent). */
  legalVersion?: string
}) {
  const db = client()
  const { data, error } = await db.auth.signUp({
    email: input.email,
    password: input.password,
    options: input.legalVersion
      ? { data: { terms_version: input.legalVersion, terms_accepted_at: new Date().toISOString() } }
      : undefined,
  })
  if (error) throw new Error(friendlyAuthError(error.message))
  if (!data.session) {
    throw new Error(
      'Cuenta creada. Revisa tu correo para confirmarla y después inicia sesión (o desactiva "Confirm email" en Supabase → Authentication → Providers para pruebas).',
    )
  }

  const { data: companyId, error: rpcError } = await db.rpc('create_company_and_owner', {
    company_name: input.companyName,
    owner_name: input.ownerName,
    owner_email: input.email,
  })
  if (rpcError) throw new Error(rpcError.message)

  return cacheBundle(await fetchLiveBundle(companyId as string))
}

/** The owner may type the company's RFC instead: the database gives the e-mail only to whoever knows the password. */
async function ownerEmailFor(rfc: string, password: string): Promise<string> {
  const { data, error } = await client().rpc('company_login_email', { p_rfc: rfc, p_password: password })
  // PGRST202: the database does not have migration 029 yet.
  if (error) throw new Error(error.code === 'PGRST202' ? 'Por ahora entra con tu correo electrónico.' : friendlyAuthError(error.message))
  const answer = data as { ok: boolean; email?: string; error?: string }
  if (!answer.ok || !answer.email) throw new Error(answer.error ?? 'RFC o contraseña incorrectos.')
  return answer.email
}

/** `keep`: "Mantener sesión iniciada"; without it the session ends when the tab or the browser is closed. */
export async function signIn(identifier: string, password: string, keep = true): Promise<LiveBundle> {
  const db = client()
  const email = identifier.includes('@') ? identifier.trim() : await ownerEmailFor(identifier, password)
  const undo = panelSession.beginSignIn(keep)
  const { data, error } = await db.auth.signInWithPassword({ email, password })
  if (error) {
    undo()
    throw new Error(error.message === 'Invalid login credentials' ? 'Correo o contraseña incorrectos.' : friendlyAuthError(error.message))
  }

  const profileRow = check(
    await db.from('profiles').select('*').eq('id', data.user.id).single(),
  )
  if (profileRow.active === false) {
    await db.auth.signOut()
    throw new Error('Tu acceso está desactivado. Pregunta a quien administra la cuenta de tu empresa.')
  }
  await db
    .from('profiles')
    .update({ last_login_at: new Date().toISOString() })
    .eq('id', data.user.id)

  return cacheBundle(await fetchLiveBundle(profileRow.company_id as string))
}

/** Sends the "choose a new password" email. Supabase answers the same whether or not the address has an
 *  account, so nobody can use this form to find out who is registered. */
export async function requestPasswordReset(email: string) {
  const { error } = await client().auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/nueva-contrasena`,
  })
  if (error) throw new Error(error.message)
}

/** Sets a new password for whoever holds the current session (the one the recovery link opened). */
export async function updateOwnPassword(password: string) {
  const db = client()
  const { error } = await db.auth.updateUser({ password })
  if (error) throw new Error(error.message)
  // A new password closes the account everywhere else: the way to cut off a device that was lost.
  await db.auth.signOut({ scope: 'others' }).catch(() => undefined)
}

/** False until migration 035 is run: before it the panel would keep showing the old address. */
export async function emailChangeReady(): Promise<boolean> {
  const { data, error } = await client().rpc('email_change_ready')
  return !error && data === true
}

/** The address this session signs in with. */
export async function signedInEmail(): Promise<string> {
  const { data } = await client().auth.getUser()
  return data.user?.email ?? ''
}

/** Asks for a new sign-in address. The password is checked first (on a throwaway client, so this session is
 *  untouched): a panel left open on a tablet is not enough to take the account. Supabase then mails the links. */
export async function requestEmailChange(newEmail: string, password: string) {
  const db = client()
  const isolated = createClient(import.meta.env.VITE_SUPABASE_URL as string, import.meta.env.VITE_SUPABASE_ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error: wrong } = await isolated.auth.signInWithPassword({ email: await signedInEmail(), password })
  if (wrong) {
    throw new Error(wrong.message === 'Invalid login credentials' ? 'La contraseña no es correcta.' : emailChangeError(wrong.message))
  }
  await isolated.auth.signOut({ scope: 'local' }).catch(() => undefined)
  const { error } = await db.auth.updateUser(
    { email: newEmail.trim().toLowerCase() },
    { emailRedirectTo: `${window.location.origin}${EMAIL_LANDING_PATH}` },
  )
  if (error) throw new Error(emailChangeError(error.message))
}

/** Returns null only when there is no stored session. A failed profile fetch
 *  (e.g. no internet) throws, so the caller can fall back to the offline cache
 *  instead of treating a tablet with a dropped connection as logged out. */
export async function restoreSession(): Promise<LiveBundle | null> {
  const db = client()
  const { data } = await db.auth.getSession()
  const userId = data.session?.user.id
  if (!userId) return null

  const { data: profileRow, error } = await db.from('profiles').select('*').eq('id', userId).single()
  if (error) throw new Error(error.message)
  if (!profileRow) return null
  if (profileRow.active === false) {
    await signOutLive()
    return null
  }

  return cacheBundle(await fetchLiveBundle(profileRow.company_id as string))
}

function cacheBundle(bundle: LiveBundle): LiveBundle {
  saveSnapshot(bundle)
  return bundle
}

/** "Cerrar sesión" closes only this device: signing out on a computer must not stop the reloj that uses the
 *  same account. A lost device is cut off by deactivating its user (Usuarios) or changing the password. */
export async function signOutLive() {
  const db = client()
  clearSnapshot()
  await db.auth.signOut({ scope: 'local' })
}

/** True once migration 034 is in: only then may a company turn the photo off (the server enforces it). */
export async function photoSwitchReady(): Promise<boolean> {
  const { data, error } = await client().rpc('photo_switch_ready')
  return !error && data === true
}

/**
 * The company's employees. PIN and credentials come only through panel_employees() (migration 021), which
 * leaves them out for roles that do not need them. Before that migration is run, the plain table is read.
 */
async function employeeRows(db: ReturnType<typeof client>, companyId: string): Promise<Record<string, unknown>[]> {
  const { data, error } = await db.rpc('panel_employees')
  if (!error) return (data ?? []) as Record<string, unknown>[]
  if (!error.message.toLowerCase().includes('could not find the function')) throw new Error(error.message)
  const old = await db.from('employees').select('*').eq('company_id', companyId).order('employee_number')
  if (old.error) throw new Error(old.error.message)
  return old.data ?? []
}

/** Supabase hands out at most 1,000 rows per request, so the attendance is read in pages. */
async function attendanceRows(db: ReturnType<typeof client>, companyId: string, since?: string) {
  const PAGE = 1000
  const rows: Record<string, unknown>[] = []
  while (rows.length < 5000) {
    let query = db.from('attendance_records').select('*').eq('company_id', companyId)
    if (since) query = query.gte('date', since)
    const res = await query
      .order('date', { ascending: false })
      .order('id')
      .range(rows.length, rows.length + PAGE - 1)
    if (res.error) return { data: null, error: res.error }
    rows.push(...res.data)
    if (res.data.length < PAGE) break
  }
  return { data: rows, error: null }
}

async function fetchLiveBundle(companyId: string): Promise<LiveBundle> {
  const db = client()
  const { data: authData } = await db.auth.getUser()

  const [
    companyRes,
    branchesRes,
    schedulesRes,
    profilesRes,
    employeesRes,
    devicesRes,
    attendanceRes,
    auditRes,
    incidenciasRes,
    correctionsRes,
    paymentsRes,
    payrollRes,
  ] = await Promise.all([
    db.from('companies').select('*').eq('id', companyId).single(),
    db.from('branches').select('*').eq('company_id', companyId).order('name'),
    db.from('schedules').select('*').eq('company_id', companyId).order('name'),
    db.from('profiles').select('*').eq('company_id', companyId),
    employeeRows(db, companyId),
    db.from('devices').select('*').eq('company_id', companyId),
    attendanceRows(db, companyId),
    db.from('audit_log').select('*').eq('company_id', companyId).order('created_at', { ascending: false }).limit(500),
    db.from('incidencias').select('*').eq('company_id', companyId).order('from_date', { ascending: false }),
    // Tablas nuevas: si la migración aún no se corrió, la lista simplemente llega vacía.
    db.from('correction_requests').select('*').eq('company_id', companyId).order('created_at', { ascending: false }),
    db.from('payments').select('*').eq('company_id', companyId).order('created_at', { ascending: false }),
    db.from('payroll_periods').select('*').eq('company_id', companyId).order('from_date', { ascending: false }),
  ])

  if (companyRes.error) throw new Error(companyRes.error.message)

  const users = (profilesRes.data ?? []).map(profileFromRow)
  const currentUser = users.find((u) => u.id === authData.user?.id) ?? users[0]
  if (!currentUser) throw new Error('No se encontró un perfil para este usuario.')

  return {
    company: companyFromRow(companyRes.data),
    branches: (branchesRes.data ?? []).map(branchFromRow),
    schedules: (schedulesRes.data ?? []).map(scheduleFromRow),
    users,
    employees: employeesRes.map(employeeFromRow),
    devices: (devicesRes.data ?? []).map(deviceFromRow),
    attendance: (attendanceRes.data ?? []).map(attendanceFromRow),
    audit: (auditRes.data ?? []).map(auditFromRow),
    incidencias: (incidenciasRes.data ?? []).map(incidenciaFromRow),
    corrections: (correctionsRes.data ?? []).map(correctionFromRow),
    payments: (paymentsRes.data ?? []).map(paymentFromRow),
    payrollPeriods: (payrollRes.data ?? []).map(payrollPeriodFromRow),
    currentUser,
  }
}

/* ---------------------------------------------------------------------------
 * The reloj checador's light refresh (see lib/clockRefresh). Unlike the full load, any error here throws:
 * a partial answer must never replace what is on screen with an empty list.
 * ------------------------------------------------------------------------- */

/** Two short fingerprints of the company's data (migration 025); null when they cannot be had. */
export async function companyDataVersion(since: string): Promise<CompanyVersion | null> {
  const { data, error } = await client().rpc('company_data_version', { p_since: since })
  if (error || !data) return null
  return data as CompanyVersion
}

export type ClockPeople = Pick<
  LiveBundle,
  'company' | 'branches' | 'schedules' | 'users' | 'employees' | 'devices' | 'incidencias' | 'currentUser'
>

export async function fetchClockPeople(companyId: string): Promise<ClockPeople> {
  const db = client()
  const { data: authData } = await db.auth.getSession()
  const [company, branches, schedules, profiles, employees, devices, incidencias] = await Promise.all([
    db.from('companies').select('*').eq('id', companyId).single(),
    db.from('branches').select('*').eq('company_id', companyId).order('name'),
    db.from('schedules').select('*').eq('company_id', companyId).order('name'),
    db.from('profiles').select('*').eq('company_id', companyId),
    employeeRows(db, companyId),
    db.from('devices').select('*').eq('company_id', companyId),
    db.from('incidencias').select('*').eq('company_id', companyId).order('from_date', { ascending: false }),
  ])
  const users = (check(profiles) ?? []).map(profileFromRow)
  const currentUser = users.find((u) => u.id === authData.session?.user.id)
  if (!currentUser) throw new Error('No se encontró un perfil para este usuario.')
  return {
    company: companyFromRow(check(company)),
    branches: (check(branches) ?? []).map(branchFromRow),
    schedules: (check(schedules) ?? []).map(scheduleFromRow),
    users,
    employees: employees.map(employeeFromRow),
    devices: (check(devices) ?? []).map(deviceFromRow),
    incidencias: (check(incidencias) ?? []).map(incidenciaFromRow),
    currentUser,
  }
}

export async function fetchRecentAttendance(companyId: string, since: string): Promise<AttendanceRecord[]> {
  return (check(await attendanceRows(client(), companyId, since)) ?? []).map(attendanceFromRow)
}

/** One person's last days, asked for by the reloj right before it registers a movement. */
export async function fetchEmployeeDays(companyId: string, employeeId: string, since: string): Promise<AttendanceRecord[]> {
  const res = await client().from('attendance_records').select('*')
    .eq('company_id', companyId).eq('employee_id', employeeId).gte('date', since)
  return (check(res) ?? []).map(attendanceFromRow)
}

/* ---------------------------------------------------------------------------
 * Writes — one function per mutation, mirroring dataStore's action names.
 * ------------------------------------------------------------------------- */

export async function liveUpdateCompany(companyId: string, patch: Partial<Company>) {
  const db = client()
  const row = companyToRow(patch)
  if (Object.keys(row).length === 0) return
  const { error } = await db.from('companies').update(row).eq('id', companyId)
  if (error) throw new Error(error.message)
}

export async function liveInsertBranch(branch: Branch) {
  const db = client()
  const { error } = await db.from('branches').insert(branchToRow(branch))
  if (error) throw new Error(error.message)
}

export async function liveUpdateBranch(id: string, patch: Partial<Branch>) {
  const db = client()
  const row = branchToPatch(patch)
  if (Object.keys(row).length === 0) return
  const { error } = await db.from('branches').update(row).eq('id', id)
  if (error) throw new Error(error.message)
}

export async function liveInsertSchedule(schedule: Schedule) {
  const db = client()
  const { error } = await db.from('schedules').insert(scheduleToRow(schedule))
  if (error) throw new Error(error.message)
}

export async function liveUpdateSchedule(id: string, patch: Partial<Schedule>) {
  const db = client()
  const row: Record<string, unknown> = {}
  if (patch.name !== undefined) row.name = patch.name
  if (patch.description !== undefined) row.description = patch.description
  // The weeks of a rotating schedule travel together in `days`: the form always sends both.
  if (patch.days !== undefined) row.days = packDays(patch.days, patch.rotation)
  if (patch.weeklyTargetHours !== undefined) row.weekly_target_hours = patch.weeklyTargetHours
  if (patch.color !== undefined) row.color = patch.color
  const { error } = await db.from('schedules').update(row).eq('id', id)
  if (error) throw new Error(error.message)
}

export async function liveInsertEmployee(employee: Employee) {
  const db = client()
  const { error } = await db.from('employees').insert(employeeToRow(employee))
  if (error) throw new Error(error.message)
}

export async function liveUpdateEmployee(id: string, patch: Partial<Employee>) {
  const db = client()
  const row: Record<string, unknown> = {}
  if (patch.branchId !== undefined) row.branch_id = patch.branchId
  if (patch.employeeNumber !== undefined) row.employee_number = patch.employeeNumber
  if (patch.firstName !== undefined) row.first_name = patch.firstName
  if (patch.lastNamePaternal !== undefined) row.last_name_paternal = patch.lastNamePaternal
  if (patch.lastNameMaternal !== undefined) row.last_name_maternal = patch.lastNameMaternal
  if (patch.fullName !== undefined) row.full_name = patch.fullName
  if (patch.position !== undefined) row.position = patch.position
  if (patch.department !== undefined) row.department = patch.department
  if (patch.email !== undefined) row.email = patch.email
  if (patch.phone !== undefined) row.phone = patch.phone
  if (patch.status !== undefined) row.status = patch.status
  if (patch.hireDate !== undefined) row.hire_date = patch.hireDate
  if (patch.scheduleId !== undefined) row.schedule_id = patch.scheduleId
  if (patch.identifications !== undefined) row.identifications = patch.identifications
  if (patch.pin !== undefined) row.pin = patch.pin
  if (patch.rfc !== undefined) row.rfc = patch.rfc
  if (patch.remotePunch !== undefined) row.remote_punch = patch.remotePunch
  if (patch.portalPunch !== undefined) row.portal_punch = patch.portalPunch
  if (patch.curp !== undefined) row.curp = patch.curp
  if (patch.address !== undefined) row.address = patch.address
  if (patch.emergencyContact !== undefined) row.emergency_contact = patch.emergencyContact
  const { error } = await db.from('employees').update(row).eq('id', id)
  if (error) throw new Error(error.message)
}

/** Insert or update the one attendance row for (employeeId, date). */
export async function liveUpsertAttendance(record: AttendanceRecord) {
  const db = client()
  const pending: AttendancePhoto[] = []
  for (const punch of record.punches) {
    if (!punch.photoEvidence) continue
    const local = await getLocalPhoto(punch.photoEvidence.id)
    if (local) {
      if (local.companyId !== record.companyId || local.employeeId !== record.employeeId || local.date !== record.date) {
        throw new Error('La foto no corresponde al empleado y fecha de la entrada.')
      }
      pending.push(local)
    }
  }
  if (pending.length) {
    // Entries by number/PIN must commit together with their photo (the database refuses them otherwise):
    // that is what the atomic function is for, and it only accepts photos of entries. The photo of any
    // other movement is plain evidence: stored first (a replay is harmless), then the day is saved.
    const entryIds = new Set(
      record.punches.filter((p) => p.type === 'entry' && p.photoEvidence).map((p) => p.photoEvidence!.id),
    )
    const atomic = pending.filter((p) => entryIds.has(p.id))
    const plain = pending.filter((p) => !entryIds.has(p.id))
    if (plain.length) {
      const rows = plain.map((p) => ({
        id: p.id, company_id: p.companyId, employee_id: p.employeeId, attendance_date: p.date,
        captured_at: p.capturedAt, width: p.width, height: p.height, data_url: p.dataUrl,
      }))
      const { error } = await db.from('attendance_photos').upsert(rows, { onConflict: 'id', ignoreDuplicates: true })
      if (error) throw new Error(error.message)
    }
    if (atomic.length) {
      // One database transaction: evidence and attendance commit together, or neither does.
      check(await db.rpc('save_attendance_with_photos', {
        p_record: { id: record.id, ...attendanceToRow(record) }, p_photos: atomic,
      }))
    } else {
      const { error } = await db.from('attendance_records').upsert(
        { id: record.id, ...attendanceToRow(record) }, { onConflict: 'employee_id,date' },
      )
      if (error) throw new Error(error.message)
    }
    // Remote evidence is now durable. Failure to clean a local copy is harmless and retryable.
    for (const photo of pending) await removeLocalPhoto(photo.id).catch(() => undefined)
    return
  }
  const { error } = await db.from('attendance_records').upsert(
    { id: record.id, ...attendanceToRow(record) }, { onConflict: 'employee_id,date' },
  )
  if (error) throw new Error(error.message)
}

export async function liveReadAttendancePhoto(id: string, companyId: string, employeeId: string): Promise<AttendancePhoto | undefined> {
  const row = check<{ id: string; company_id: string; employee_id: string; attendance_date: string;
    captured_at: string; data_url: string; width: number; height: number } | null>(await client().from('attendance_photos').select('*')
    .eq('id', id).eq('company_id', companyId).eq('employee_id', employeeId).maybeSingle())
  if (!row) return undefined
  return { id: row.id, companyId: row.company_id, employeeId: row.employee_id, date: row.attendance_date,
    capturedAt: row.captured_at, dataUrl: row.data_url, width: row.width, height: row.height }
}

export async function liveInsertDevice(device: Device) {
  const db = client()
  const { error } = await db.from('devices').insert(deviceToRow(device))
  if (error) throw new Error(error.message)
}

/**
 * Saves a request by id; replaying a queued write is safe. It updates first: a plain upsert also has
 * to pass the database rule for NEW rows (pending, asked by me), so every approval was rejected.
 */
async function saveRequest(table: 'incidencias' | 'correction_requests', row: { id: string }) {
  const db = client()
  const updated = await db.from(table).update(row).eq('id', row.id).select('id')
  if (updated.error) throw new Error(updated.error.message)
  if (updated.data.length > 0) return
  const { error } = await db.from(table).upsert(row, { onConflict: 'id' })
  if (error) throw new Error(error.message)
}

export async function liveUpsertIncidencia(incidencia: Incidencia) {
  await saveRequest('incidencias', incidenciaToRow(incidencia))
}

export async function liveUpsertCorrection(request: CorrectionRequest) {
  await saveRequest('correction_requests', correctionToRow(request))
}

/** Closes a period on the server (one transaction; the server re-checks every rule). Online only:
 *  a close that is merely "queued" would not stop anyone from editing in the meantime. */
export async function liveClosePayrollPeriod(input: {
  from: string
  to: string
  note?: string
  summary: PayrollEmployeeRow[]
  totals: PayrollTotals
}): Promise<PayrollPeriod> {
  const { data, error } = await client().rpc('close_payroll_period', {
    p_from: input.from,
    p_to: input.to,
    p_note: input.note ?? null,
    p_summary: input.summary,
    p_totals: input.totals,
  })
  if (error) throw new Error(error.message)
  return payrollPeriodFromRow(data as Record<string, unknown>)
}

export async function liveReopenPayrollPeriod(id: string, reason: string): Promise<PayrollPeriod> {
  const { data, error } = await client().rpc('reopen_payroll_period', { p_id: id, p_reason: reason })
  if (error) throw new Error(error.message)
  return payrollPeriodFromRow(data as Record<string, unknown>)
}

/** The secret code of an employee's personal link (migration 026); `renew` voids the previous one.
 *  null: the database does not have that function yet. */
export async function liveEmployeeLinkCode(employeeId: string, renew = false): Promise<string | null> {
  const { data, error } = await client().rpc('employee_link', { p_employee_id: employeeId, p_renew: renew })
  if (!error) return data as string
  if (error.code === 'PGRST202' || error.code === '42883') return null
  throw new Error(error.message)
}

export async function liveDeleteIncidencia(id: string) {
  const db = client()
  const { error } = await db.from('incidencias').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

/** Audit rows are append-only: a replayed write that finds its row already there is done. It is a
 *  plain insert because "on conflict do nothing" also demands permission to READ the audit log,
 *  which supervisors and the reloj do not have. */
export async function liveInsertAudit(entry: AuditLog) {
  const db = client()
  const { error } = await db.from('audit_log').insert(auditToRow(entry))
  if (error && error.code !== '23505') throw new Error(error.message)
}

/* -------------------------------------------------------------------------- */
/*  Change history written by the database (migration 032)                     */
/* -------------------------------------------------------------------------- */

const historyMissing = (e: { code?: string; message: string }) =>
  e.code === '42P01' || e.code === 'PGRST205' || e.code === 'PGRST202' || /record_history|history_verify/.test(e.message)

/** Newest first, older than `before`. `null` when the database does not have migration 032 yet. */
export async function liveFetchHistory(limit: number, before?: number): Promise<HistoryRow[] | null> {
  let query = client()
    .from('record_history')
    .select('seq, table_name, operation, label, actor_name, actor_role, ip, changed_at, old_data, new_data, hash')
    .order('seq', { ascending: false })
    .limit(limit)
  if (before !== undefined) query = query.lt('seq', before)
  const { data, error } = await query
  if (error) {
    if (historyMissing(error)) return null
    throw new Error(error.message)
  }
  return data as HistoryRow[]
}

/** The database recomputes every row's fingerprint and says whether the chain is whole. */
export async function liveVerifyHistory() {
  return check(await client().rpc('history_verify')) as { ok: boolean; total: number; brokenAt?: number; brokenDate?: string; lastHash?: string }
}

export async function liveUpdateProfile(id: string, patch: Partial<User>) {
  const db = client()
  const row = profileToPatch(patch)
  if (Object.keys(row).length === 0) return
  const { error } = await db.from('profiles').update(row).eq('id', id)
  if (error) throw new Error(error.message)
}

/**
 * Creates the sign-in for a new panel user or employee. A throwaway client
 * (no session persistence) is used for `signUp`, so the admin who is doing the
 * inviting stays signed in; the profile row is then created by an RPC that
 * checks the caller is an owner/admin of the same company.
 */
export async function liveCreateUserAccount(input: {
  name: string
  email: string
  password: string
  role: RoleKey
  employeeId?: string
  branchIds: string[]
  departments: string[]
}): Promise<User> {
  const db = client()
  const url = import.meta.env.VITE_SUPABASE_URL as string
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string
  const isolated = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { data, error } = await isolated.auth.signUp({ email: input.email, password: input.password })
  if (error) throw new Error(friendlyAuthError(error.message))
  const userId = data.user?.id
  if (!userId) throw new Error('No se pudo crear el acceso. Intenta con otro correo.')

  const { error: rpcError } = await db.rpc('admin_create_profile', {
    p_user_id: userId,
    p_name: input.name,
    p_email: input.email,
    p_role: input.role,
    p_employee_id: input.employeeId ?? null,
    p_branch_ids: input.branchIds,
    p_departments: input.departments,
  })
  if (rpcError) throw new Error(rpcError.message)

  const { data: row, error: rowError } = await db.from('profiles').select('*').eq('id', userId).single()
  if (rowError) throw new Error(rowError.message)
  return profileFromRow(row)
}
