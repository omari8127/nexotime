-- =============================================================================
-- NEXOTIME · 024 · Empleados entran con el RFC de la empresa y su sesión dura 30 días
-- =============================================================================
-- Qué hace:
--   • employee_portal_login: la empresa se identifica con su RFC (se aceptan
--     espacios o guiones). El código anterior del portal sigue funcionando, para
--     los enlaces ya repartidos y para una empresa que aún no tenga RFC.
--   • La sesión del portal dura 30 días (antes 12 horas). La app solo la conserva
--     en el celular del empleado, no en la tablet ni en un equipo de la empresa.
--   • Si un administrador cambia el PIN de alguien, se cierran sus sesiones.
--   • Dos empresas no pueden tener el mismo RFC.
--   • platform_set_rfc(): tu panel puede capturar el RFC al dar de alta.
--
-- Ejecuta DESPUÉS de las migraciones 010 y 017 a 023. Es seguro repetirla.
-- =============================================================================

begin;

do $$ begin
  create unique index if not exists companies_rfc_key
    on public.companies (upper(regexp_replace(rfc, '[\s-]', '', 'g')))
    where btrim(coalesce(rfc, '')) <> '';
exception when unique_violation then
  raise notice 'Hay dos empresas con el mismo RFC: corrígelo y vuelve a correr este archivo.';
end $$;

create or replace function public.employee_portal_login(
  p_company_code text,
  p_employee_number text,
  p_pin text
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_fail constant jsonb := jsonb_build_object(
    'ok', false, 'error', 'RFC de la empresa, número de empleado o PIN incorrectos.');
  v_company public.companies%rowtype;
  v_rfc text := upper(regexp_replace(coalesce(p_company_code, ''), '[\s-]', '', 'g'));
  v_key text := lower(btrim(coalesce(p_employee_number, '')));
  v_digits text;
  v_attempt public.employee_portal_attempts%rowtype;
  v_employee public.employees%rowtype;
  v_matches integer;
  v_token text;
  v_expires timestamptz := now() + interval '30 days';
  v_minutes integer;
begin
  if v_key = '' or length(v_key) > 40
     or coalesce(length(p_pin), 0) not between 1 and 12
     or coalesce(length(btrim(p_company_code)), 0) not between 1 and 40 then
    return v_fail;
  end if;

  select * into v_company from public.companies c
  where v_rfc <> '' and upper(regexp_replace(c.rfc, '[\s-]', '', 'g')) = v_rfc
  limit 1;
  if not found then
    select * into v_company from public.companies c where c.portal_code = upper(btrim(p_company_code));
  end if;
  if v_company.id is null then
    return v_fail;
  end if;
  if not v_company.portal_enabled or v_company.subscription_status = 'canceled' then
    return jsonb_build_object('ok', false, 'error', 'El portal de empleados de esta empresa no está disponible.');
  end if;

  -- Igual que en el reloj checador: el número tal cual ("EMP-007") o solo sus dígitos ("7").
  select count(*) into v_matches
  from public.employees e
  where e.company_id = v_company.id and e.status = 'active' and lower(e.employee_number) = v_key;
  if v_matches = 1 then
    select * into v_employee
    from public.employees e
    where e.company_id = v_company.id and e.status = 'active' and lower(e.employee_number) = v_key;
  elsif v_matches = 0 then
    v_digits := regexp_replace(v_key, '\D', '', 'g');
    if v_digits <> '' and length(v_digits) <= 12 then
      -- CASE: la conversión solo se evalúa en números que sí son dígitos (un AND no garantiza el orden).
      select count(*) into v_matches
      from public.employees e
      where e.company_id = v_company.id and e.status = 'active'
        and case when regexp_replace(e.employee_number, '\D', '', 'g') ~ '^\d{1,12}$'
                 then regexp_replace(e.employee_number, '\D', '', 'g')::numeric end = v_digits::numeric;
      if v_matches = 1 then
        select * into v_employee
        from public.employees e
        where e.company_id = v_company.id and e.status = 'active'
          and case when regexp_replace(e.employee_number, '\D', '', 'g') ~ '^\d{1,12}$'
                   then regexp_replace(e.employee_number, '\D', '', 'g')::numeric end = v_digits::numeric;
      end if;
    end if;
  end if;

  -- Los intentos se cuentan por EMPLEADO, no por cómo se escribió su número.
  if v_matches = 1 then
    v_key := 'id:' || v_employee.id::text;
  else
    v_key := 'n:' || v_key;
  end if;

  -- Un día sin intentos borra el historial (y con él, el bloqueo progresivo).
  delete from public.employee_portal_attempts a
  where a.company_id = v_company.id and a.updated_at < now() - interval '1 day';

  insert into public.employee_portal_attempts (company_id, employee_key)
  values (v_company.id, v_key)
  on conflict (company_id, employee_key) do nothing;
  select * into v_attempt
  from public.employee_portal_attempts a
  where a.company_id = v_company.id and a.employee_key = v_key
  for update;

  if v_attempt.locked_until is not null and v_attempt.locked_until > now() then
    v_minutes := greatest(1, ceil(extract(epoch from (v_attempt.locked_until - now())) / 60)::integer);
    return jsonb_build_object(
      'ok', false,
      'error', case
        when v_minutes >= 120 then format('Demasiados intentos. Espera %s h e inténtalo de nuevo.', ceil(v_minutes / 60.0)::integer)
        else format('Demasiados intentos. Espera %s min e inténtalo de nuevo.', v_minutes)
      end);
  end if;

  if v_matches <> 1 or coalesce(v_employee.pin, '') = '' or v_employee.pin <> p_pin then
    -- 5 fallos = un bloqueo; cada bloqueo seguido dura 4 veces más: 15 min, 1 h, 4 h, 16 h, 24 h.
    update public.employee_portal_attempts a
    set failed_count = case when a.failed_count + 1 >= 5 then 0 else a.failed_count + 1 end,
        lock_count = case when a.failed_count + 1 >= 5 then least(a.lock_count + 1, 6) else a.lock_count end,
        locked_until = case
          when a.failed_count + 1 >= 5
            then now() + make_interval(mins => least(15 * (4 ^ a.lock_count)::integer, 1440))
          else null
        end,
        updated_at = now()
    where a.company_id = v_company.id and a.employee_key = v_key;
    return v_fail;
  end if;

  delete from public.employee_portal_attempts a
  where a.company_id = v_company.id and a.employee_key = v_key;
  delete from public.employee_portal_sessions s where s.expires_at < now();

  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.employee_portal_sessions (token_hash, company_id, employee_id, expires_at)
  values (encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), v_company.id, v_employee.id, v_expires);

  return jsonb_build_object('ok', true, 'token', v_token, 'expiresAt', v_expires);
end;
$$;

-- Con sesiones de 30 días: un PIN restablecido por la administración las cierra. (Cuando el propio empleado
-- cambia su PIN desde el portal no hay usuario de panel, y su sesión sigue.)
create or replace function public.close_portal_sessions_on_pin_reset()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is not null and new.pin is distinct from old.pin then
    delete from public.employee_portal_sessions s where s.employee_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists employees_close_portal_sessions on public.employees;
create trigger employees_close_portal_sessions after update of pin on public.employees
  for each row execute function public.close_portal_sessions_on_pin_reset();

create or replace function public.platform_set_rfc(p_company_id uuid, p_rfc text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'No autorizado';
  end if;
  update public.companies c
  set rfc = upper(regexp_replace(coalesce(p_rfc, ''), '[\s-]', '', 'g'))
  where c.id = p_company_id;
  if not found then
    raise exception 'La empresa no existe';
  end if;
end;
$$;

revoke all on function public.platform_set_rfc(uuid, text) from public, anon;
grant execute on function public.platform_set_rfc(uuid, text) to authenticated;

commit;

notify pgrst, 'reload schema';

-- Comprobación: "empresas_sin_rfc" son las que todavía entran con el código anterior.
select
  (select count(*) from pg_catalog.pg_proc where proname = 'platform_set_rfc' and pronamespace = 'public'::regnamespace) as instalada,
  (select count(*) from public.companies where btrim(coalesce(rfc, '')) = '') as empresas_sin_rfc;
