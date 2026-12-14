-- 032: auditoría a prueba de cambios y candados sobre lo que calcula el teléfono o el reloj.
--
-- 1. record_history: la base de datos anota sola cada alta, cambio y baja (quién, cuándo, antes y
--    después). Nadie puede editarla ni borrarla desde el programa, y cada renglón lleva la huella del
--    anterior: history_verify() detecta si alguien la alteró.
-- 2. Retardo, horas y estado de lo que escriben el celular, el reloj o una cuenta de empleado los calcula
--    el servidor. Antes se aceptaban como los mandara el aparato.
-- 3. La bitácora lleva la hora del servidor y el reloj o un empleado no pueden inventar acciones.
--
-- No borra ni cambia registros existentes. Se puede ejecutar más de una vez.

begin;

/* ----------------------------- 1. el historial ----------------------------- */

create table if not exists public.record_history (
  seq bigint generated always as identity primary key,
  company_id uuid not null,
  table_name text not null,
  row_id text not null,
  operation text not null check (operation in ('insert', 'update', 'delete', 'login')),
  label text,
  actor_id uuid,
  actor_name text not null,
  actor_role text not null,
  ip text,
  changed_at timestamptz not null,
  old_data jsonb,
  new_data jsonb,
  prev_hash text,
  hash text not null
);
create index if not exists record_history_company_idx on public.record_history (company_id, seq desc);

alter table public.record_history enable row level security;
revoke all on public.record_history from public, anon, authenticated, service_role;
grant select on public.record_history to authenticated;

drop policy if exists record_history_select on public.record_history;
create policy record_history_select on public.record_history
  for select using (company_id = public.current_company_id() and public.is_manager());

create or replace function public.record_history_hash(h public.record_history)
returns text language sql stable set search_path = ''
as $$
  select encode(sha256(convert_to(jsonb_build_array(
    h.prev_hash, h.company_id, h.table_name, h.row_id, h.operation, h.label, h.actor_id, h.actor_name,
    h.actor_role, h.ip, extract(epoch from h.changed_at)::text, h.old_data, h.new_data)::text, 'UTF8')), 'hex');
$$;

-- Lo secreto nunca entra al historial: solo queda que cambió.
create or replace function public.history_redact(p jsonb)
returns jsonb language sql immutable set search_path = ''
as $$
  select case when p is null then null else coalesce((
    select jsonb_object_agg(e.key, case
      when jsonb_typeof(e.value) = 'null' then e.value
      when e.key in ('pin', 'identifications', 'portal_code', 'pairing_code', 'data_url', 'token_hash') then '"(oculto)"'::jsonb
      when e.key in ('summary', 'totals') then '"(ver Cierre de periodo)"'::jsonb
      when jsonb_typeof(e.value) = 'string' and length(e.value #>> '{}') > 500 then '"(imagen o texto largo)"'::jsonb
      else e.value end)
    from jsonb_each(p) e), '{}'::jsonb) end;
$$;

create or replace function public.history_write(
  p_company uuid, p_table text, p_row text, p_operation text, p_label text, p_employee uuid, p_old jsonb, p_new jsonb
)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  h public.record_history%rowtype;
  v_headers text := current_setting('request.headers', true);
begin
  if p_company is null then return; end if;

  h.actor_id := auth.uid();
  if h.actor_id is not null then
    select p.name, p.role into h.actor_name, h.actor_role from public.profiles p where p.id = h.actor_id;
    if h.actor_name is null then
      if exists (select 1 from public.platform_admins a where a.user_id = h.actor_id) then
        h.actor_name := 'Proveedor (NEXOTIME)';
        h.actor_role := 'platform';
      else
        h.actor_name := 'Cuenta sin perfil';
        h.actor_role := 'unknown';
      end if;
    end if;
  elsif coalesce(v_headers, '') <> '' then
    select e.full_name into h.actor_name from public.employees e where e.id = p_employee;
    h.actor_name := coalesce(h.actor_name, 'Empleado') || ' (desde su celular)';
    h.actor_role := 'portal';
  else
    h.actor_name := 'Base de datos o proceso automático';
    h.actor_role := 'system';
  end if;

  begin
    h.ip := nullif(btrim(coalesce(v_headers::jsonb ->> 'cf-connecting-ip', '')), '');
  exception when others then
    h.ip := null;
  end;

  -- Un renglón a la vez por empresa: la cadena de huellas no puede tener dos ramas.
  perform pg_advisory_xact_lock(hashtextextended('history:' || p_company::text, 0));
  select r.hash into h.prev_hash from public.record_history r where r.company_id = p_company order by r.seq desc limit 1;

  h.company_id := p_company;
  h.table_name := p_table;
  h.row_id := coalesce(p_row, '');
  h.operation := p_operation;
  h.label := p_label;
  h.changed_at := clock_timestamp();
  h.old_data := p_old;
  h.new_data := p_new;
  h.hash := public.record_history_hash(h);

  insert into public.record_history
    (company_id, table_name, row_id, operation, label, actor_id, actor_name, actor_role, ip, changed_at, old_data, new_data, prev_hash, hash)
  values
    (h.company_id, h.table_name, h.row_id, h.operation, h.label, h.actor_id, h.actor_name, h.actor_role, h.ip, h.changed_at, h.old_data, h.new_data, h.prev_hash, h.hash);
end;
$$;

create or replace function public.history_capture()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  o jsonb;
  n jsonb;
  v_row jsonb;
  v_old jsonb := '{}'::jsonb;
  v_new jsonb := '{}'::jsonb;
  v_company uuid;
  v_employee uuid;
  v_label text;
  v_ignored text[] := array['updated_at', 'last_login_at', 'last_seen_at'];
  k text;
begin
  if tg_op <> 'INSERT' then o := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then n := to_jsonb(new); end if;
  v_row := coalesce(n, o);
  v_company := case when tg_table_name = 'companies' then (v_row ->> 'id')::uuid else (v_row ->> 'company_id')::uuid end;

  -- Borrado de una empresa completa (panel del proveedor): se anota una sola vez, en companies.
  if tg_table_name = 'companies' and tg_op = 'DELETE' then
    delete from public.record_history where company_id = v_company
      and current_setting('nexotime.deleting_company', true) = v_company::text;
  elsif current_setting('nexotime.deleting_company', true) = v_company::text then
    return null;
  end if;
  -- El borrado automático de fotos a los 90 días no es un cambio de nadie.
  if tg_table_name = 'attendance_photos' and auth.uid() is null then return null; end if;

  -- El reloj avisa a cada rato que sigue encendido: eso no es un cambio.
  if tg_table_name = 'devices' then v_ignored := v_ignored || 'status'; end if;

  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(n) loop
      if k <> all (v_ignored) and (o -> k) is distinct from (n -> k) then
        v_old := v_old || jsonb_build_object(k, o -> k);
        v_new := v_new || jsonb_build_object(k, n -> k);
      end if;
    end loop;
    if v_new = '{}'::jsonb then return null; end if;
    o := v_old;
    n := v_new;
  end if;

  v_employee := case when tg_table_name = 'employees' then (v_row ->> 'id')::uuid else (v_row ->> 'employee_id')::uuid end;
  v_label := coalesce(
    v_row ->> 'full_name',
    (select e.full_name from public.employees e where e.id = v_employee),
    v_row ->> 'name');
  v_label := concat_ws(' · ', v_label, coalesce(v_row ->> 'date', v_row ->> 'attendance_date', v_row ->> 'from_date'));

  perform public.history_write(
    v_company, tg_table_name, v_row ->> 'id', lower(tg_op), nullif(v_label, ''), v_employee,
    public.history_redact(o), public.history_redact(n));
  return null;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['attendance_records', 'employees', 'schedules', 'branches', 'companies', 'profiles',
                           'incidencias', 'correction_requests', 'devices', 'payroll_periods', 'payments'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists history_capture on public.%I', t);
      execute format('create trigger history_capture after insert or update or delete on public.%I
                      for each row execute function public.history_capture()', t);
    end if;
  end loop;
end $$;

drop trigger if exists history_capture on public.attendance_photos;
create trigger history_capture after update or delete on public.attendance_photos
  for each row execute function public.history_capture();

-- Entradas al portal del empleado.
create or replace function public.history_portal_login()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform public.history_write(
    new.company_id, 'employee_portal_sessions', new.employee_id::text, 'login',
    (select e.full_name from public.employees e where e.id = new.employee_id), new.employee_id, null, null);
  return null;
end;
$$;
drop trigger if exists history_portal_login on public.employee_portal_sessions;
create trigger history_portal_login after insert on public.employee_portal_sessions
  for each row execute function public.history_portal_login();

-- Ni editar, ni borrar, ni vaciar.
create or replace function public.history_locked()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if current_setting('nexotime.deleting_company', true) = old.company_id::text then return old; end if;
  end if;
  raise exception 'El historial de cambios no se puede modificar ni borrar.';
end;
$$;
drop trigger if exists record_history_locked on public.record_history;
create trigger record_history_locked before update or delete on public.record_history
  for each row execute function public.history_locked();
drop trigger if exists record_history_no_truncate on public.record_history;
create trigger record_history_no_truncate before truncate on public.record_history
  for each statement execute function public.history_locked();

create or replace function public.history_verify()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  h public.record_history%rowtype;
  v_last text;
  v_total bigint := 0;
begin
  if not coalesce(public.is_manager(), false) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  for h in select * from public.record_history r where r.company_id = public.current_company_id() order by r.seq loop
    if h.prev_hash is distinct from v_last or h.hash is distinct from public.record_history_hash(h) then
      return jsonb_build_object('ok', false, 'total', v_total, 'brokenAt', h.seq, 'brokenDate', h.changed_at);
    end if;
    v_last := h.hash;
    v_total := v_total + 1;
  end loop;
  return jsonb_build_object('ok', true, 'total', v_total, 'lastHash', v_last);
end;
$$;

/* ------------------- 2. retardo y horas los calcula el servidor ------------ */

create or replace function public.clock_minutes(p text)
returns integer language sql immutable set search_path = ''
as $$
  select case when p ~ '^([01]\d|2[0-3]):[0-5]\d$' then split_part(p, ':', 1)::integer * 60 + split_part(p, ':', 2)::integer end;
$$;

-- Las mismas reglas que src/lib/attendance.ts (recomputeRecord), con las semanas rotativas de rotation.ts.
create or replace function public.attendance_math(p_punches jsonb, p_days jsonb, p_settings jsonb, p_date date)
returns jsonb language plpgsql immutable set search_path = ''
as $$
declare
  v_weeks integer;
  v_week integer := 1;
  v_anchor date;
  v_day jsonb;
  v_enabled boolean;
  d_entry integer; d_exit integer; d_out integer; d_in integer;
  p_entry integer; p_exit integer; p_out integer; p_in integer;
  v_tolerance integer := coalesce((p_settings ->> 'entryToleranceMinutes')::integer, 10);
  v_threshold integer := coalesce((p_settings ->> 'overtimeThresholdMinutes')::integer, 15);
  v_track boolean := coalesce((p_settings ->> 'trackLunch')::boolean, true);
  v_worked integer := 0;
  v_scheduled integer := 0;
  v_late integer := 0;
  v_overtime integer := 0;
  v_status text;
begin
  select greatest(coalesce(max((d ->> 'week')::integer), 1), 1), max((d ->> 'anchor')::date)
    into v_weeks, v_anchor
  from jsonb_array_elements(p_days) d;
  if v_weeks > 1 and v_anchor is not null then
    v_week := (((date_trunc('week', p_date::timestamp)::date - date_trunc('week', v_anchor::timestamp)::date) / 7)
               % v_weeks + v_weeks) % v_weeks + 1;
  end if;
  select d into v_day from jsonb_array_elements(p_days) d
  where d ->> 'weekday' = to_char(p_date, 'dy') and coalesce((d ->> 'week')::integer, 1) = v_week
  limit 1;
  v_enabled := coalesce((v_day ->> 'enabled')::boolean, false);
  d_entry := public.clock_minutes(v_day ->> 'entry');
  d_exit := public.clock_minutes(v_day ->> 'exit');
  d_out := public.clock_minutes(v_day ->> 'lunchOut');
  d_in := public.clock_minutes(v_day ->> 'lunchIn');

  select public.clock_minutes(max(p ->> 'time') filter (where p ->> 'type' = 'entry')),
         public.clock_minutes(max(p ->> 'time') filter (where p ->> 'type' = 'exit')),
         public.clock_minutes(max(p ->> 'time') filter (where p ->> 'type' = 'lunch_out')),
         public.clock_minutes(max(p ->> 'time') filter (where p ->> 'type' = 'lunch_in'))
    into p_entry, p_exit, p_out, p_in
  from jsonb_array_elements(p_punches) p;

  if p_entry is not null and p_exit is not null then
    v_worked := (p_exit - p_entry + 1440) % 1440;
    if p_out is not null and p_in is not null then
      v_worked := v_worked - (p_in - p_out + 1440) % 1440;
    end if;
    v_worked := greatest(v_worked, 0);
  end if;

  if v_enabled and d_entry is not null and d_exit is not null then
    v_scheduled := (d_exit - d_entry + 1440) % 1440;
    if d_out is not null and d_in is not null then
      v_scheduled := v_scheduled - (d_in - d_out + 1440) % 1440;
    end if;
    v_scheduled := greatest(v_scheduled, 0);
  end if;

  if p_entry is not null and d_entry is not null then
    v_late := p_entry - d_entry;
    if v_enabled and d_exit < d_entry and p_entry < d_exit then v_late := v_late + 1440; end if;
    if v_late <= v_tolerance then v_late := 0; end if;
  end if;

  if v_worked - v_scheduled > v_threshold then v_overtime := v_worked - v_scheduled; end if;

  -- Quien checa está en su jornada: que falte la salida todavía no es una falta.
  v_status := case
    when not v_enabled then 'rest'
    when p_entry is null then 'absent'
    when p_exit is null then case when v_late > 0 then 'late' else 'present' end
    when v_track and p_out is null and p_in is not null then 'incomplete'
    when v_late > 0 then 'late'
    when v_overtime > 0 then 'overtime'
    else 'present'
  end;

  return jsonb_build_object('worked', v_worked, 'scheduled', v_scheduled, 'late', v_late, 'overtime', v_overtime,
                            'missing', greatest(v_scheduled - v_worked, 0), 'status', v_status);
end;
$$;

create or replace function public.guard_attendance_math()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_role text := public.current_role();
  v_prev jsonb := '[]'::jsonb;
  existing public.attendance_records%rowtype;
  v_company public.companies%rowtype;
  v_days jsonb;
  v_local timestamp;
  v_now integer;
  m jsonb;
begin
  -- El propietario, administradores, RH y supervisores corrigen a mano (y queda en el historial).
  -- Aquí se vigila lo demás: el reloj, una cuenta de empleado y el portal del celular (método "app").
  if not (coalesce(v_role in ('kiosk', 'employee'), false)
          or (auth.uid() is null and exists (
                select 1 from jsonb_array_elements(new.punches) p where p ->> 'method' = 'app'))) then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    existing := old;
  else
    select * into existing from public.attendance_records a where a.employee_id = new.employee_id and a.date = new.date;
  end if;
  v_prev := coalesce(existing.punches, '[]'::jsonb);
  new.note := existing.note;
  new.schedule_id := coalesce(existing.schedule_id,
                              (select e.schedule_id from public.employees e where e.id = new.employee_id));

  -- Sin movimientos nuevos, nada de lo calculado cambia.
  if tg_op = 'UPDATE' and new.punches = old.punches then
    new.status := old.status;
    new.worked_minutes := old.worked_minutes;
    new.scheduled_minutes := old.scheduled_minutes;
    new.late_minutes := old.late_minutes;
    new.overtime_minutes := old.overtime_minutes;
    new.missing_minutes := old.missing_minutes;
    return new;
  end if;

  select * into v_company from public.companies c where c.id = new.company_id;

  -- Una cuenta de empleado solo checa a la hora en que está checando.
  if v_role = 'employee' then
    v_local := public.portal_local_now(v_company.timezone);
    v_now := extract(hour from v_local)::integer * 60 + extract(minute from v_local)::integer;
    if new.date not between v_local::date - 1 and v_local::date or exists (
         select 1 from jsonb_array_elements(new.punches) p
         where not (v_prev @> jsonb_build_array(p))
           and coalesce(least(abs(public.clock_minutes(p ->> 'time') - v_now),
                              1440 - abs(public.clock_minutes(p ->> 'time') - v_now)), 9999) > 5) then
      raise exception 'La hora no coincide con la de la empresa. Actualiza la página e inténtalo de nuevo.';
    end if;
  end if;

  select s.days into v_days from public.schedules s where s.id = new.schedule_id;
  if jsonb_typeof(v_days) = 'array' then
    m := public.attendance_math(new.punches, v_days, v_company.attendance_settings, new.date);
    new.status := m ->> 'status';
    new.worked_minutes := (m ->> 'worked')::integer;
    new.scheduled_minutes := (m ->> 'scheduled')::integer;
    new.late_minutes := (m ->> 'late')::integer;
    new.overtime_minutes := (m ->> 'overtime')::integer;
    new.missing_minutes := (m ->> 'missing')::integer;
  end if;
  return new;
end;
$$;

drop trigger if exists attendance_server_math on public.attendance_records;
create trigger attendance_server_math before insert or update on public.attendance_records
  for each row execute function public.guard_attendance_math();

/* ------------------------------ 3. la bitácora ----------------------------- */

alter table public.audit_log add column if not exists recorded_at timestamptz not null default now();

create or replace function public.guard_audit_actor()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  v_name text;
  v_role text;
begin
  if auth.uid() is null then return new; end if;
  select p.name, p.role into v_name, v_role from public.profiles p where p.id = auth.uid();
  if found then
    new.actor_id := auth.uid();
    new.actor_name := v_name;
    new.actor_role := v_role;
    -- El reloj y los empleados solo anotan lo que ellos hacen; lo demás se descarta sin error.
    if (v_role = 'kiosk' and new.action <> 'face.rejected')
       or (v_role = 'employee' and new.action not in
             ('face.rejected', 'attendance.correction_requested', 'incidencia.create', 'incidencia.cancel')) then
      return null;
    end if;
  end if;
  -- La hora la pone el servidor. Se respeta la del aparato hasta 7 días atrás (guardados sin internet).
  new.recorded_at := now();
  new.created_at := least(now(), greatest(coalesce(new.created_at, now()), now() - interval '7 days'));
  return new;
end;
$$;

/* --------------------------------- permisos -------------------------------- */

revoke all on function public.record_history_hash(public.record_history) from public, anon, authenticated;
revoke all on function public.history_redact(jsonb) from public, anon, authenticated;
revoke all on function public.history_write(uuid, text, text, text, text, uuid, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.clock_minutes(text) from public, anon, authenticated;
revoke all on function public.attendance_math(jsonb, jsonb, jsonb, date) from public, anon, authenticated;
revoke all on function public.history_verify() from public, anon;
grant execute on function public.history_verify() to authenticated;

commit;

notify pgrst, 'reload schema';

select 'Listo: auditoría y candados activados' as resultado;
