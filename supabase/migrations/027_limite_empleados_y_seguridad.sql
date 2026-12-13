-- =============================================================================
-- NEXOTIME · 027 · Límite de empleados por empresa y refuerzos de seguridad
-- =============================================================================
-- Límite:
--   • companies.employee_limit: empleados ACTIVOS que la empresa puede tener
--     (vacío = sin límite, como hasta ahora). Solo lo cambia el administrador de
--     la plataforma; la base rechaza el alta o la reactivación que se pase.
-- Seguridad:
--   • Un administrador ya no puede desactivar ni cambiar al propietario.
--   • Entrar al portal: tope de intentos fallidos también por conexión (no solo
--     por empleado), para que no se pueda ir probando empleado por empleado.
--   • Funciones que solo usa el panel dejan de estar abiertas sin sesión.
--
-- No cambia ni borra datos. Ejecuta DESPUÉS de la 026. Es seguro repetirla.
-- =============================================================================

begin;

-- 1. Límite de empleados -------------------------------------------------------
alter table public.companies add column if not exists employee_limit integer;
alter table public.companies drop constraint if exists companies_employee_limit_check;
alter table public.companies add constraint companies_employee_limit_check
  check (employee_limit is null or employee_limit between 1 and 10000);

-- El candado de la suscripción (017) ahora también cuida el límite.
create or replace function public.guard_subscription_write()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null or public.is_platform_admin() then
    return new;
  end if;

  if new.plan is distinct from old.plan
     or new.subscription_status is distinct from old.subscription_status
     or new.trial_ends_at is distinct from old.trial_ends_at
     or new.current_period_end is distinct from old.current_period_end
     or new.employee_limit is distinct from old.employee_limit then
    raise exception 'El plan y el estado de la suscripción solo los cambia el sistema de cobro';
  end if;
  return new;
end;
$$;

create or replace function public.guard_employee_limit()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_limit integer;
  v_count integer;
begin
  if new.status is distinct from 'active' or auth.uid() is null then
    return new;
  end if;
  -- Editar a alguien que ya está activo no suma a nadie.
  if tg_op = 'UPDATE' then
    if old.status = 'active' and old.company_id = new.company_id then
      return new;
    end if;
  elsif exists (select 1 from public.employees e where e.id = new.id and e.status = 'active') then
    return new;
  end if;

  select c.employee_limit into v_limit from public.companies c where c.id = new.company_id;
  if v_limit is null then
    return new;
  end if;
  -- Dos altas al mismo tiempo no deben colarse las dos en el último lugar.
  perform pg_advisory_xact_lock(hashtextextended('employee_limit:' || new.company_id::text, 0));
  select count(*) into v_count
  from public.employees e
  where e.company_id = new.company_id and e.status = 'active' and e.id <> new.id;
  if v_count >= v_limit then
    raise exception 'Tu plan permite hasta % empleados activos. Para registrar más, habla con tu proveedor.', v_limit
      using errcode = 'NX402';
  end if;
  return new;
end;
$$;

drop trigger if exists employees_limit_guard on public.employees;
create trigger employees_limit_guard
  before insert or update of status, company_id on public.employees
  for each row execute function public.guard_employee_limit();

create or replace function public.platform_set_employee_limit(p_company_id uuid, p_limit integer)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'No autorizado';
  end if;
  if p_limit is not null and p_limit not between 1 and 10000 then
    raise exception 'El límite debe ser de 1 a 10000, o quedar vacío';
  end if;
  update public.companies c set employee_limit = p_limit where c.id = p_company_id;
  if not found then
    raise exception 'La empresa no existe';
  end if;
end;
$$;

-- La lista del panel (017), con el límite.
create or replace function public.platform_list_companies()
returns jsonb
language plpgsql security definer stable set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'No autorizado';
  end if;

  return coalesce((
    select jsonb_agg(row_to_json(t) order by t.created_at desc)
    from (
      select
        c.id,
        c.name,
        c.created_at,
        c.plan,
        c.subscription_status,
        c.trial_ends_at,
        c.current_period_end,
        c.employee_limit,
        o.name as owner_name,
        o.email as owner_email,
        (select count(*) from public.employees e where e.company_id = c.id and e.status = 'active') as active_employees,
        (select max(p.last_login_at) from public.profiles p where p.company_id = c.id) as last_login_at,
        (select coalesce(sum(y.amount), 0) from public.payments y where y.company_id = c.id) as total_paid,
        (select max(y.created_at) from public.payments y where y.company_id = c.id) as last_payment_at
      from public.companies c
      left join lateral (
        select p.name, p.email
        from public.profiles p
        where p.company_id = c.id and p.role = 'owner'
        order by p.created_at
        limit 1
      ) o on true
    ) t
  ), '[]'::jsonb);
end;
$$;

-- 2. El propietario queda protegido ---------------------------------------------
create or replace function public.guard_owner_profile()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_role text := public.current_role();
begin
  -- Sin rol = migraciones y panel de la plataforma: no aplica.
  if old.role = 'owner' and old.id is distinct from auth.uid() and v_role is not null and v_role <> 'owner' then
    raise exception 'Solo el propietario puede cambiar la cuenta de un propietario';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_owner_guard on public.profiles;
create trigger profiles_owner_guard
  before update on public.profiles
  for each row execute function public.guard_owner_profile();

-- 3. Intentos fallidos por conexión ----------------------------------------------
create table if not exists public.portal_ip_failures (
  ip_key text primary key,           -- huella de la dirección, no la dirección
  failed integer not null default 0,
  window_start timestamptz not null default now()
);
alter table public.portal_ip_failures enable row level security;
revoke all on public.portal_ip_failures from public, anon, authenticated;

-- La función de siempre (024) pasa a llamarse _core y se envuelve con el tope.
do $$
begin
  if to_regprocedure('public.employee_portal_login_core(text,text,text)') is null then
    alter function public.employee_portal_login(text, text, text) rename to employee_portal_login_core;
  end if;
end $$;
revoke all on function public.employee_portal_login_core(text, text, text) from public, anon, authenticated;

create or replace function public.employee_portal_login(
  p_company_code text,
  p_employee_number text,
  p_pin text
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_ip text;
  v_key text;
  v_result jsonb;
begin
  -- La dirección real la pone la red de Supabase; quien llama no la puede inventar.
  begin
    v_ip := btrim(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'cf-connecting-ip', ''));
  exception when others then
    v_ip := '';
  end;
  if v_ip <> '' then
    v_key := encode(sha256(convert_to(v_ip, 'UTF8')), 'hex');
    delete from public.portal_ip_failures f where f.window_start < now() - interval '15 minutes';
    if exists (select 1 from public.portal_ip_failures f where f.ip_key = v_key and f.failed >= 30) then
      return jsonb_build_object('ok', false, 'error', 'Demasiados intentos desde esta conexión. Espera 15 minutos.');
    end if;
  end if;

  v_result := public.employee_portal_login_core(p_company_code, p_employee_number, p_pin);

  if v_key is not null and not coalesce((v_result ->> 'ok')::boolean, false) then
    insert into public.portal_ip_failures as f (ip_key, failed) values (v_key, 1)
    on conflict (ip_key) do update set failed = f.failed + 1;
  end if;
  return v_result;
end;
$$;

revoke all on function public.employee_portal_login(text, text, text) from public;
grant execute on function public.employee_portal_login(text, text, text) to anon, authenticated;

-- 4. Funciones del panel: solo con sesión -----------------------------------------
revoke all on function public.platform_set_employee_limit(uuid, integer) from public, anon;
grant execute on function public.platform_set_employee_limit(uuid, integer) to authenticated;
revoke all on function public.platform_list_companies() from public, anon;
grant execute on function public.platform_list_companies() to authenticated;
revoke all on function public.admin_create_profile(uuid, text, text, text, uuid, uuid[], text[]) from public, anon;
grant execute on function public.admin_create_profile(uuid, text, text, text, uuid, uuid[], text[]) to authenticated;
-- Google Drive (006) es opcional: puede que esta base no lo tenga.
do $$
declare
  f text;
begin
  foreach f in array array['public.get_google_drive_status()', 'public.disconnect_google_drive()'] loop
    if to_regprocedure(f) is not null then
      execute format('revoke all on function %s from public, anon', f);
      execute format('grant execute on function %s to authenticated', f);
    end if;
  end loop;
end $$;
revoke all on function public.guard_employee_limit() from public, anon, authenticated;
revoke all on function public.guard_owner_profile() from public, anon, authenticated;

commit;

notify pgrst, 'reload schema';

-- Comprobación: debe decir 1, 2 y 0.
select
  (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'companies' and column_name = 'employee_limit') as columna_limite,
  (select count(*) from pg_catalog.pg_trigger
    where tgname in ('employees_limit_guard', 'profiles_owner_guard')) as candados,
  (select count(*) from pg_catalog.pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('admin_create_profile', 'disconnect_google_drive', 'platform_list_companies', 'employee_portal_login_core')
      and has_function_privilege('anon', p.oid, 'execute')) as abiertas_sin_sesion;
