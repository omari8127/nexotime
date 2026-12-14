// Security tests of the database: builds it in memory from schema + migrations and attacks it.
// No network, no real data.
//
//   npm i --no-save @electric-sql/pglite
//   node supabase/tests/security.mjs
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const from = process.env.PGLITE_DIR
const load = (file) => import(from ? pathToFileURL(path.join(from, file)).href : '@electric-sql/pglite' + (file === 'index.js' ? '' : '/contrib/pgcrypto'))
const { PGlite } = await load('index.js')
const { pgcrypto } = await load(from ? 'contrib/pgcrypto.js' : 'contrib/pgcrypto')
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

const db = new PGlite({ extensions: { pgcrypto } })
// The parts of Supabase the migrations lean on, including its default grants.
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text, encrypted_password text, created_at timestamptz default now(), updated_at timestamptz);
  create table auth.mfa_factors (id uuid, user_id uuid);
  create function auth.uid() returns uuid language sql stable as
    $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as
    $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`)
const all = fs.readdirSync(path.join(root, 'migrations')).filter((f) => f.endsWith('.sql')).sort()
// 006 (Google Drive) is optional and not installed in production.
const files = [
  'schema.sql',
  ...all.filter((f) => f < '006' || (f > '006' && f < '008')).map((f) => 'migrations/' + f),
  'patches/NX01_fotos_entrada.sql',
  ...all.filter((f) => f >= '008').map((f) => 'migrations/' + f),
]
for (const f of files) {
  let sql = fs.readFileSync(path.join(root, f), 'utf8')
  // pg_cron only exists on the real server.
  if (f.includes('009_')) sql = sql.slice(0, sql.indexOf('commit;') + 'commit;'.length)
  await db.exec(sql)
}

const q = async (s, p = []) => (await db.query(s, p)).rows
const one = async (s, p) => (await q(s, p))[0]

/** Runs a statement the way the browser would: role anon or authenticated, with that person's token. */
async function as(who, sql, params = [], headers = null) {
  const role = who ? 'authenticated' : 'anon'
  const claims = who ? JSON.stringify({ sub: who.id, aal: 'aal1', role }) : ''
  await db.query(`select set_config('request.jwt.claims', $1, false), set_config('request.headers', $2, false)`, [claims, headers ? JSON.stringify(headers) : ''])
  await db.exec(`set role ${role}`)
  try {
    const r = await db.query(sql, params)
    return { ok: true, rows: r.rows, n: r.affectedRows ?? 0 }
  } catch (e) {
    return { ok: false, error: e.message, rows: [], n: 0 }
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claims', '', false), set_config('request.headers', '', false)`)
  }
}

let passed = 0
let failed = 0
function check(label, ok, detail = '') {
  ok ? passed++ : failed++
  console.log(ok ? '  bien ' : '  FALLA', label, ok ? '' : String(detail).slice(0, 200))
}
/** The attempt must be refused: an error, or no row read or written. */
async function refused(label, who, sql, params) {
  const r = await as(who, sql, params)
  check(label, !r.ok || (r.rows.length === 0 && r.n === 0), JSON.stringify(r.rows[0] ?? r.n))
}

/* --------------------------------- two companies -------------------------------- */
const mkCompany = async (name, rfc) =>
  (await one(`insert into public.companies (name, rfc, subscription_status, current_period_end) values ($1,$2,'active', now()+interval '30 days') returning id`, [name, rfc])).id
const A = await mkCompany('A', 'AAA010101AA1')
const B = await mkCompany('B', 'BBB010101BB1')
const branch = (await one(`insert into public.branches (company_id,name) values ($1,'Centro') returning id`, [A])).id
const days = JSON.stringify(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((weekday) => ({ weekday, enabled: true, entry: '09:00', exit: '18:00', lunchOut: '14:00', lunchIn: '15:00' })))
const schedule = (await one(`insert into public.schedules (company_id,name,days) values ($1,'Día',$2) returning id`, [A, days])).id
const employee = async (n, pin) =>
  (await one(`insert into public.employees (company_id,branch_id,schedule_id,employee_number,first_name,last_name_paternal,full_name,pin,portal_punch) values ($1,$2,$3,$4,'N','P',$4,$5,true) returning id`, [A, branch, schedule, n, pin])).id
const e1 = await employee('EMP-1', '4829')
const e2 = await employee('EMP-2', '5930')
const account = async (company, role, employeeId = null) => {
  const id = (await one(`insert into auth.users (email) values ($1) returning id`, [role + Math.random() + '@x.mx'])).id
  await q(`insert into public.profiles (id,company_id,name,email,role,employee_id) values ($1,$2,$3,'u@x.mx',$4,$5)`, [id, company, role, role, employeeId])
  return { id }
}
const U = {}
for (const role of ['owner', 'admin', 'hr', 'supervisor', 'kiosk']) U[role] = await account(A, role)
U.employee = await account(A, 'employee', e1)
U.other = await account(B, 'owner')

const upsert = (who, emp, punches, extra = '0,0') =>
  as(who, `insert into public.attendance_records (company_id,branch_id,employee_id,date,schedule_id,punches,status,late_minutes,worked_minutes)
    values ($1,$2,$3,current_date,$4,$5,'present',${extra})
    on conflict (employee_id,date) do update set punches=excluded.punches, status=excluded.status, late_minutes=excluded.late_minutes, worked_minutes=excluded.worked_minutes
    returning status, late_minutes, worked_minutes`, [A, branch, emp, schedule, JSON.stringify(punches)])
const P = (type, time, method = 'face') => ({ type, time, method })

console.log('\nRetardos y horas los decide el servidor')
let r = await upsert(U.kiosk, e1, [P('entry', '09:40')])
check('el reloj manda 0 de retardo y quedan 40', r.rows[0]?.late_minutes === 40 && r.rows[0].status === 'late', JSON.stringify(r))
r = await upsert(U.kiosk, e1, [P('entry', '09:40'), P('lunch_out', '14:00'), P('lunch_in', '15:00'), P('exit', '18:00')], '0,1440')
check('el reloj manda 1440 minutos y quedan los reales', r.rows[0]?.worked_minutes === 440, JSON.stringify(r))
r = await as(U.employee, `update public.attendance_records set late_minutes=0, status='overtime', overtime_minutes=600, note='ok' where employee_id=$1 returning late_minutes, overtime_minutes, note`, [e1])
check('un empleado no puede quitarse el retardo ni ponerse extras', !r.ok || (r.rows[0]?.late_minutes === 40 && r.rows[0].overtime_minutes === 0 && r.rows[0].note === null), JSON.stringify(r))
r = await as(U.kiosk, `update public.attendance_records set late_minutes=0 where employee_id=$1 returning late_minutes`, [e1])
check('la cuenta del reloj tampoco', !r.ok || r.rows[0]?.late_minutes === 40, JSON.stringify(r))
await refused('el reloj no puede borrar checadas', U.kiosk, `delete from public.attendance_records where employee_id=$1 returning id`, [e1])

for (const method of ['qr', 'barcode', 'employee_number']) {
  r = await upsert(U.kiosk, e2, [P('entry', '09:00', method)])
  check(`entrada por ${method} sin foto se rechaza`, !r.ok && /foto/.test(r.error), JSON.stringify(r))
}
const photo = { id: '22222222-2222-4222-8222-222222222222', capturedAt: new Date().toISOString() }
const jpeg = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, ...new Array(300).fill(1), 0xff, 0xd9]).toString('base64')
r = await as(U.kiosk, `insert into public.attendance_photos (id,company_id,employee_id,attendance_date,captured_at,width,height,data_url) values ($1,$2,$3,current_date,$4,320,240,$5)`, [photo.id, A, e2, photo.capturedAt, jpeg])
r = await upsert(U.kiosk, e2, [{ ...P('entry', '09:00', 'qr'), photoEvidence: photo }])
check('entrada por qr con su foto se acepta', r.ok, r.error)
r = await upsert(U.kiosk, e2, [{ ...P('entry', '09:00', 'qr'), photoEvidence: photo }, P('exit', '18:00', 'qr')])
check('la salida con gafete no pide foto', r.ok, r.error)

console.log('\nFoto opcional por empresa (034)')
const photoSetting = (who, company, value) => as(who, `update public.companies set attendance_settings = jsonb_set(coalesce(attendance_settings,'{}'), '{checkin}', $2::jsonb) where id=$1 returning id`, [company, JSON.stringify({ photo: value })])
const e3 = await employee('EMP-3', '6041')
r = await upsert(U.kiosk, e3, [P('entry', '09:00', 'employee_number')])
check('de fábrica sigue siendo obligatoria', !r.ok && /foto/.test(r.error), JSON.stringify(r))
await refused('el reloj no puede apagar la foto', U.kiosk, `update public.companies set attendance_settings='{"checkin":{"photo":false}}' where id=$1 returning id`, [A])
await refused('otra empresa no puede apagarla', U.other, `update public.companies set attendance_settings='{"checkin":{"photo":false}}' where id=$1 returning id`, [A])
await photoSetting(U.other, B, false)
r = await upsert(U.kiosk, e3, [P('entry', '09:00', 'employee_number')])
check('que otra empresa la apague no cambia la mía', !r.ok, JSON.stringify(r))
r = await photoSetting(U.owner, A, false)
check('el dueño apaga la foto', r.rows.length === 1, JSON.stringify(r))
r = await upsert(U.kiosk, e3, [P('entry', '09:00', 'employee_number')])
check('apagada, la entrada con PIN se guarda sin foto', r.ok, r.error)
await photoSetting(U.owner, A, true)
const e4 = await employee('EMP-4', '7152')
r = await upsert(U.kiosk, e4, [P('entry', '09:00', 'qr')])
check('al encenderla vuelve a exigirse', !r.ok && /foto/.test(r.error), JSON.stringify(r))
r = await as(U.kiosk, `select public.photo_switch_ready() as ok`)
check('el programa detecta que la actualización está', r.rows[0]?.ok === true, JSON.stringify(r))

console.log('\nCambio de correo (035)')
const mailOf = async (u) => (await one(`select email from public.profiles where id=$1`, [u.id])).email
// Supabase changes auth.users only after the links are opened; no one is signed in at that moment.
await q(`update auth.users set email='nuevo@x.mx' where id=$1`, [U.owner.id])
check('al cambiar el correo, el panel muestra el nuevo', (await mailOf(U.owner)) === 'nuevo@x.mx', await mailOf(U.owner))
check('no toca el correo de las demás cuentas', (await mailOf(U.kiosk)) === 'u@x.mx' && (await mailOf(U.other)) === 'u@x.mx')
r = await as(U.owner, `select public.email_change_ready() as ok`)
check('el programa detecta que la actualización está', r.rows[0]?.ok === true, JSON.stringify(r))
await refused('nadie puede llamar la función de sincronizar', U.owner, `select public.sync_profile_email()`)

console.log('\nEmpresas aisladas entre sí')
for (const t of ['employees', 'branches', 'schedules', 'attendance_records', 'attendance_photos', 'audit_log', 'profiles', 'payments', 'incidencias', 'devices', 'payroll_periods', 'correction_requests', 'record_history'])
  await refused('otra empresa no lee ' + t, U.other, `select * from public.${t} where company_id=$1 limit 1`, [A])
await refused('otra empresa no edita empleados', U.other, `update public.employees set first_name='x' where company_id=$1 returning id`, [A])

console.log('\nSin sesión (cualquiera en internet)')
for (const t of ['employees', 'companies', 'attendance_records', 'audit_log', 'profiles', 'portal_links', 'employee_portal_sessions', 'platform_admins', 'record_history'])
  await refused('no lee ' + t, null, `select * from public.${t} limit 1`)

console.log('\nPermisos')
await refused('un empleado no ve a otro empleado', U.employee, `select id from public.employees where id=$1`, [e2])
await refused('un supervisor no se hace dueño', U.supervisor, `update public.profiles set role='owner' where id=$1 returning role`, [U.supervisor.id])
await refused('un admin no cambia la cuenta del dueño', U.admin, `update public.profiles set email='x@x.mx' where role='owner' and company_id=$1 returning email`, [A])
await refused('un admin no toma el RFC de otra empresa', U.admin, `update public.companies set rfc='BBB010101BB1' where id=$1 returning rfc`, [A])
await refused('un admin no se sube el plan', U.admin, `update public.companies set plan='empresa' where id=$1 returning plan`, [A])
for (const f of await q(`select proname, pg_get_function_identity_arguments(oid) a from pg_proc where pronamespace='public'::regnamespace and proname like 'platform\\_%' and proname <> 'platform_member'`)) {
  const args = f.a ? f.a.split(', ').map((x) => 'null::' + x.split(' ').slice(1).join(' ')).join(',') : ''
  r = await as(U.owner, `select public.${f.proname}(${args}) as r`)
  check('un dueño no ejecuta ' + f.proname, !r.ok, JSON.stringify(r.rows).slice(0, 80))
}
const open = await q(`select relname from pg_class where relnamespace='public'::regnamespace and relkind='r' and not relrowsecurity`)
check('todas las tablas tienen protección por fila', open.length === 0, open.map((t) => t.relname))

console.log('\nCuentas desactivadas (un iPad perdido)')
const lost = await account(A, 'kiosk')
const setActive = (who, id, value) => as(who, `update public.profiles set active=$2 where id=$1 returning active`, [id, value])
await refused('el reloj no desactiva a nadie', U.kiosk, `update public.profiles set active=false where id=$1 returning active`, [lost.id])
r = await setActive(U.admin, lost.id, false)
check('un admin desactiva la cuenta del reloj', r.rows[0]?.active === false, JSON.stringify(r))
for (const t of ['employees', 'attendance_records', 'attendance_photos', 'companies', 'branches'])
  await refused('la cuenta desactivada ya no lee ' + t, lost, `select * from public.${t} limit 1`)
r = await upsert(lost, e2, [P('entry', '09:00')])
check('ni guarda checadas', !r.ok, JSON.stringify(r.rows))
r = await setActive(lost, lost.id, true)
check('ni se puede reactivar sola', (await one(`select active from public.profiles where id=$1`, [lost.id])).active === false, JSON.stringify(r))
r = await setActive(U.admin, lost.id, true)
check('un admin la vuelve a activar', r.rows[0]?.active === true, JSON.stringify(r))
await refused('un admin no desactiva al dueño', U.admin, `update public.profiles set active=false where id=$1 returning active`, [U.owner.id])
await refused('nadie se desactiva a sí mismo', U.admin, `update public.profiles set active=false where id=$1 returning active`, [U.admin.id])

console.log('\nBitácora e historial')
const insertLog = (who, action, date = null) =>
  as(who, `insert into public.audit_log (company_id,actor_name,actor_role,action,entity_type,entity_id,entity_label,created_at) values ($1,'Otro','owner',$2,'x','1','x',coalesce($3::timestamptz, now()))`, [A, action, date])
await insertLog(U.kiosk, 'employee.delete')
await insertLog(U.employee, 'settings.update')
check('el reloj y los empleados no inventan acciones', (await q(`select 1 from public.audit_log`)).length === 0)
await insertLog(U.admin, 'employee.edit', '2020-01-01')
const log = await one(`select actor_name, actor_role, created_at > now() - interval '8 days' as recent from public.audit_log`)
check('la bitácora firma con la cuenta real y no admite fechas viejas', log?.actor_name === 'admin' && log.actor_role === 'admin' && log.recent, JSON.stringify(log))
await refused('nadie borra la bitácora', U.owner, `delete from public.audit_log returning id`)

await as(U.admin, `delete from public.attendance_records where employee_id=$1`, [e1])
const last = await one(`select operation, actor_name, table_name, old_data from public.record_history order by seq desc limit 1`)
check('un borrado hecho por fuera de la pantalla queda anotado', last.operation === 'delete' && last.actor_name === 'admin' && last.table_name === 'attendance_records' && last.old_data.late_minutes === 40, JSON.stringify(last))
await as(U.admin, `update public.employees set pin='7391' where id=$1`, [e2])
check('el PIN no entra al historial', !(await one(`select 1 x from public.record_history where coalesce(old_data::text,'')||coalesce(new_data::text,'') ~ '4829|5930|7391'`)))
await refused('el dueño no borra el historial', U.owner, `delete from public.record_history returning seq`)
await refused('el dueño no edita el historial', U.owner, `update public.record_history set actor_name='x' returning seq`)
await refused('nadie escribe el historial a mano', U.admin, `select public.history_write($1,'a','b','insert',null,null,null,null)`, [A])
await refused('un empleado no lee el historial', U.employee, `select * from public.record_history limit 1`)
for (const sql of ['delete from public.record_history', `update public.record_history set label='x'`, 'truncate public.record_history']) {
  const error = await db.exec(sql).then(() => null, (e) => e.message)
  check(`ni desde la consola de la base se puede: ${sql.split(' ')[0]}`, !!error)
}
r = await as(U.owner, `select public.history_verify() as r`)
check('la cadena de huellas está completa', r.rows[0]?.r.ok === true, JSON.stringify(r))
await db.exec(`alter table public.record_history disable trigger record_history_locked;
  update public.record_history set actor_name='otro' where seq=(select min(seq)+2 from public.record_history where company_id='${A}');
  alter table public.record_history enable trigger record_history_locked;`)
r = await as(U.owner, `select public.history_verify() as r`)
check('si alguien altera un renglón con la llave maestra, se nota', r.rows[0]?.r.ok === false, JSON.stringify(r))

console.log('\nPortal del empleado')
const login = (pin, ip) => as(null, `select public.employee_portal_login('AAA010101AA1','EMP-1',$1) as r`, [pin], { 'cf-connecting-ip': ip })
for (let i = 0; i < 6; i++) await login('0000', '10.0.0.9')
r = await login('4829', '10.0.0.9')
check('adivinar el PIN se bloquea', r.rows[0]?.r.ok === false, JSON.stringify(r.rows[0]?.r))

console.log(`\n${passed} bien, ${failed} fallas`)
process.exit(failed ? 1 : 0)
