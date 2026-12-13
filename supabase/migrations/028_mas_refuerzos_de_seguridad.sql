-- =============================================================================
-- NEXOTIME · 028 · Más refuerzos de seguridad
-- =============================================================================
--   • La cuenta de empleado del panel solo agrega checadas del reloj, igual que
--     la tablet: ya no puede escribir capturas manuales.
--   • Incidencias: un supervisor no puede decir que la pidió otra persona y así
--     aprobarse la suya.
--   • Auditoría: el nombre y el rol salen de la sesión, no de lo que se mande.
--   • Un empleado no puede quedar en una sucursal u horario de otra empresa.
--
-- No cambia ni borra datos. Ejecuta DESPUÉS de la 027. Es seguro repetirla.
-- =============================================================================

begin;

-- 1. Checadas: la regla de la 011, ahora también para la cuenta de empleado ----
create or replace function public.guard_attendance_write()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  caller_role text := public.current_role();
  v_old jsonb := '[]'::jsonb;
begin
  if auth.uid() is null or caller_role in ('owner', 'admin', 'hr') then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    v_old := old.punches;
  else
    -- La app guarda con "insert … on conflict do update": este disparador corre como INSERT aunque el
    -- día ya exista. Lo ya guardado (de otro reloj, del teléfono o de RH) no cuenta como movimiento nuevo.
    select a.punches into v_old
    from public.attendance_records a
    where a.employee_id = new.employee_id and a.date = new.date;
    v_old := coalesce(v_old, '[]'::jsonb);
  end if;

  if caller_role = 'employee' then
    if new.employee_id is distinct from public.current_employee_id() then
      raise exception 'Solo puedes registrar tu propia asistencia';
    end if;
    if new.date < current_date - 1 or new.date > current_date + 1 then
      raise exception 'Solo puedes registrar asistencia de hoy';
    end if;
  end if;

  if caller_role = 'kiosk' then
    -- Un reloj sin conexión puede subir varios días de golpe, pero no el pasado lejano ni el futuro.
    if new.date < current_date - 7 or new.date > current_date + 1 then
      raise exception 'El reloj solo puede registrar asistencia de los últimos 7 días';
    end if;
  end if;

  if caller_role in ('kiosk', 'employee') then
    -- Todo movimiento nuevo debe venir de un método del reloj: nunca una captura manual ni editada.
    if exists (
      select 1
      from jsonb_array_elements(new.punches) p
      where not (v_old @> jsonb_build_array(p))
        and (
          coalesce(p ->> 'method', '') not in ('face', 'qr', 'barcode', 'employee_number', 'pin')
          or coalesce(p ->> 'edited', 'false') not in ('false', 'null', '')
        )
    ) then
      raise exception 'Desde esta cuenta solo se pueden registrar checadas del reloj; las correcciones las hace el personal autorizado';
    end if;
  end if;

  if tg_op = 'UPDATE' then
    if new.employee_id is distinct from old.employee_id or new.date is distinct from old.date then
      raise exception 'No se puede cambiar el empleado ni la fecha de un registro';
    end if;
    if not (new.punches @> old.punches) then
      raise exception 'No puedes modificar movimientos ya registrados: solicita una corrección';
    end if;
  end if;
  return new;
end;
$$;

-- 2. Quién pidió la incidencia -------------------------------------------------
create or replace function public.guard_incidencia_requester()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if public.current_role() = 'supervisor' then
    if tg_op = 'INSERT' then
      new.requested_by_id := auth.uid();
    else
      new.requested_by_id := old.requested_by_id;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists incidencias_requester_guard on public.incidencias;
create trigger incidencias_requester_guard
  before insert or update on public.incidencias
  for each row execute function public.guard_incidencia_requester();

-- 3. Quién aparece en la auditoría ----------------------------------------------
create or replace function public.guard_audit_actor()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text;
  v_role text;
begin
  -- Sin sesión = portal del empleado y migraciones, que ya ponen el actor en el servidor.
  if auth.uid() is null then
    return new;
  end if;
  select p.name, p.role into v_name, v_role from public.profiles p where p.id = auth.uid();
  if found then
    new.actor_id := auth.uid();
    new.actor_name := v_name;
    new.actor_role := v_role;
  end if;
  return new;
end;
$$;

drop trigger if exists audit_actor_guard on public.audit_log;
create trigger audit_actor_guard
  before insert on public.audit_log
  for each row execute function public.guard_audit_actor();

-- 4. Sucursal y horario de la misma empresa -------------------------------------
create or replace function public.guard_employee_refs()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.company_id = old.company_id
       and new.branch_id is not distinct from old.branch_id
       and new.schedule_id is not distinct from old.schedule_id then
      return new;
    end if;
  end if;
  if new.branch_id is not null and not exists (
    select 1 from public.branches b where b.id = new.branch_id and b.company_id = new.company_id
  ) then
    raise exception 'La sucursal no pertenece a tu empresa';
  end if;
  if new.schedule_id is not null and not exists (
    select 1 from public.schedules s where s.id = new.schedule_id and s.company_id = new.company_id
  ) then
    raise exception 'El horario no pertenece a tu empresa';
  end if;
  return new;
end;
$$;

drop trigger if exists employees_refs_guard on public.employees;
create trigger employees_refs_guard
  before insert or update of branch_id, schedule_id, company_id on public.employees
  for each row execute function public.guard_employee_refs();

revoke all on function public.guard_incidencia_requester() from public, anon, authenticated;
revoke all on function public.guard_audit_actor() from public, anon, authenticated;
revoke all on function public.guard_employee_refs() from public, anon, authenticated;

commit;

-- Comprobación: debe decir 4.
select count(*) as candados_nuevos from pg_catalog.pg_trigger
where tgname in ('attendance_guard', 'incidencias_requester_guard', 'audit_actor_guard', 'employees_refs_guard');
