-- =============================================================================
-- NEXOTIME · 017 · Panel del administrador de la plataforma (/admin)
-- =============================================================================
-- Qué hace:
--   • Tabla platform_admins: quién es dueño de NEXOTIME. Desde el navegador nadie
--     puede leerla ni escribirla; se llena una sola vez desde el SQL Editor.
--   • Exige verificación en dos pasos: sin el código del celular, la base
--     rechaza todo aunque la contraseña sea correcta.
--   • Funciones platform_*: listar empresas, darlas de alta, registrar pagos y
--     cambiar plan / vencimiento / suspensión. Todas revisan que quien llama esté
--     en platform_admins.
--   • El candado de la suscripción (004) deja pasar a esas personas; para todos
--     los demás sigue igual.
--
-- No cambia ni borra datos de ninguna empresa.
-- Ejecuta DESPUÉS de las migraciones 002 a 016. Es seguro repetirla.
--
-- DESPUÉS de ejecutarla, regístrate como administrador (una sola vez):
--   1. Supabase → Authentication → Users → Add user → Create new user.
--      Usa un correo SOLO para administrar (no el de una empresa), una
--      contraseña larga y marca "Auto Confirm User".
--   2. Ejecuta en el SQL Editor, cambiando el correo:
--        insert into public.platform_admins (user_id)
--        select id from auth.users where lower(email) = lower('TU_CORREO')
--        on conflict do nothing;
--   3. Entra en tu dirección secreta del panel (ver src/lib/adminDoor.ts). La
--      primera vez te pedirá ligar una app de códigos (Google Authenticator o
--      Microsoft Authenticator). HAZLO DE INMEDIATO: hasta entonces, quien
--      tuviera tu contraseña podría ligar la suya.
--
-- SI PIERDES TU CELULAR, quita el código viejo y vuelve a ligar uno:
--        delete from auth.mfa_factors where user_id =
--          (select id from auth.users where lower(email) = lower('TU_CORREO'));
-- =============================================================================

begin;

create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.platform_admins enable row level security;
revoke all on public.platform_admins from public, anon, authenticated;

-- ¿La cuenta está en la lista? (sirve para pedirle el código; no da ningún permiso)
create or replace function public.platform_member()
returns boolean
language sql security definer stable set search_path = ''
as $$
  select exists (select 1 from public.platform_admins a where a.user_id = auth.uid())
$$;

-- El permiso de verdad: en la lista Y con el código del celular en esta sesión (aal2).
create or replace function public.is_platform_admin()
returns boolean
language sql security definer stable set search_path = ''
as $$
  select public.platform_member() and coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;

revoke all on function public.platform_member() from public, anon;
revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.platform_member() to authenticated;
grant execute on function public.is_platform_admin() to authenticated;

-- El candado de 004, ahora dejando pasar al administrador de la plataforma.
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
     or new.current_period_end is distinct from old.current_period_end then
    raise exception 'El plan y el estado de la suscripción solo los cambia el sistema de cobro';
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Lista de empresas (solo datos de la cuenta y conteos: nada de asistencia,
-- fotos, rostros ni PIN)
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- Alta de empresa. El navegador crea primero el acceso (auth.signUp en un
-- cliente aparte) y aquí se liga como propietario de una empresa nueva.
-- -----------------------------------------------------------------------------
create or replace function public.platform_create_company(
  p_user_id uuid,
  p_company_name text,
  p_owner_name text,
  p_email text,
  p_plan text,
  p_status text,
  p_until timestamptz,
  p_timezone text
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_company uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'No autorizado';
  end if;
  if coalesce(btrim(p_company_name), '') = '' or coalesce(btrim(p_owner_name), '') = '' then
    raise exception 'Falta el nombre de la empresa o del responsable';
  end if;
  if p_plan is null or p_plan not in ('basico', 'profesional', 'empresa') then
    raise exception 'Plan no válido';
  end if;
  if p_status is null or p_status not in ('trialing', 'active') then
    raise exception 'Estado no válido';
  end if;
  if p_until is null or p_until <= now() then
    raise exception 'La fecha de vencimiento debe ser futura';
  end if;
  if not exists (
    select 1 from auth.users u
    where u.id = p_user_id
      and lower(u.email) = lower(btrim(p_email))
      and u.created_at > now() - interval '15 minutes'
  ) then
    raise exception 'La cuenta no existe o no es reciente. Revisa que el correo no esté ya registrado.';
  end if;
  if exists (select 1 from public.profiles p where p.id = p_user_id) then
    raise exception 'Ese correo ya pertenece a una empresa';
  end if;

  insert into public.companies (name, legal_name, timezone, plan, subscription_status, trial_ends_at, current_period_end)
  values (
    btrim(p_company_name),
    btrim(p_company_name),
    coalesce(nullif(btrim(p_timezone), ''), 'America/Mexico_City'),
    p_plan,
    p_status,
    case when p_status = 'trialing' then p_until else now() end,
    case when p_status = 'active' then p_until end
  )
  returning id into v_company;

  insert into public.profiles (id, company_id, name, email, role)
  values (p_user_id, v_company, btrim(p_owner_name), lower(btrim(p_email)), 'owner');

  return v_company;
end;
$$;

-- -----------------------------------------------------------------------------
-- Registrar un pago: lo anota y recorre el vencimiento, todo junto
-- -----------------------------------------------------------------------------
create or replace function public.platform_register_payment(
  p_company_id uuid,
  p_amount numeric,
  p_months integer,
  p_plan text,
  p_reference text
)
returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare
  v_current timestamptz;
  v_end timestamptz;
begin
  if not public.is_platform_admin() then
    raise exception 'No autorizado';
  end if;
  if p_amount is null or p_amount < 0 then
    raise exception 'El monto no es válido';
  end if;
  if p_months is null or p_months not between 1 and 36 then
    raise exception 'Los meses deben ser de 1 a 36';
  end if;
  if p_plan is not null and p_plan not in ('basico', 'profesional', 'empresa') then
    raise exception 'Plan no válido';
  end if;

  select c.current_period_end into v_current from public.companies c where c.id = p_company_id for update;
  if not found then
    raise exception 'La empresa no existe';
  end if;

  -- Si todavía le quedaban días pagados, se suman; si ya venció, cuenta desde hoy.
  v_end := greatest(coalesce(v_current, now()), now()) + make_interval(months => p_months);

  insert into public.payments (company_id, amount, months_covered, reference)
  values (p_company_id, p_amount, p_months, coalesce(btrim(p_reference), ''));

  update public.companies c
  set subscription_status = 'active', current_period_end = v_end, plan = coalesce(p_plan, c.plan)
  where c.id = p_company_id;

  return v_end;
end;
$$;

-- -----------------------------------------------------------------------------
-- Cambiar plan, estado o vencimiento sin registrar pago (activar, extender la
-- prueba, suspender)
-- -----------------------------------------------------------------------------
create or replace function public.platform_set_subscription(
  p_company_id uuid,
  p_plan text,
  p_status text,
  p_until timestamptz
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'No autorizado';
  end if;
  if p_plan is null or p_plan not in ('basico', 'profesional', 'empresa') then
    raise exception 'Plan no válido';
  end if;
  if p_status is null or p_status not in ('trialing', 'active', 'canceled') then
    raise exception 'Estado no válido';
  end if;
  if p_status <> 'canceled' and p_until is null then
    raise exception 'Falta la fecha de vencimiento';
  end if;

  update public.companies c
  set plan = p_plan,
      subscription_status = p_status,
      trial_ends_at = case when p_status = 'trialing' then p_until else c.trial_ends_at end,
      current_period_end = case when p_status = 'active' then p_until else c.current_period_end end
  where c.id = p_company_id;
  if not found then
    raise exception 'La empresa no existe';
  end if;
end;
$$;

revoke all on function public.platform_list_companies() from public, anon;
revoke all on function public.platform_create_company(uuid, text, text, text, text, text, timestamptz, text) from public, anon;
revoke all on function public.platform_register_payment(uuid, numeric, integer, text, text) from public, anon;
revoke all on function public.platform_set_subscription(uuid, text, text, timestamptz) from public, anon;
grant execute on function public.platform_list_companies() to authenticated;
grant execute on function public.platform_create_company(uuid, text, text, text, text, text, timestamptz, text) to authenticated;
grant execute on function public.platform_register_payment(uuid, numeric, integer, text, text) to authenticated;
grant execute on function public.platform_set_subscription(uuid, text, text, timestamptz) to authenticated;

commit;

notify pgrst, 'reload schema';

-- Comprobación: debe decir 5 funciones. "administradores" será 0 hasta que sigas
-- los pasos de arriba.
select
  (select count(*) from pg_catalog.pg_proc where proname like 'platform\_%' and pronamespace = 'public'::regnamespace) as funciones,
  (select count(*) from public.platform_admins) as administradores;
