-- =============================================================================
-- NEXOTIME · 020 · Eliminar empresas desde el panel del administrador
-- =============================================================================
-- Qué hace:
--   • platform_delete_company(): borra UNA empresa completa (empleados, asistencia,
--     fotos, incidencias, cierres de periodo, mensajes de soporte, pagos…) y los
--     accesos (usuarios) de esa empresa, para que sus correos queden libres.
--   • Solo la puede llamar el administrador de la plataforma con su código del celular
--     (is_platform_admin, migración 017).
--   • Candados:
--       - hay que mandar el nombre exacto de la empresa (evita borrar otra por error);
--       - una empresa con pagos registrados no se borra, a menos que se confirme aparte;
--       - nunca borra un acceso de administrador de la plataforma.
--   • Ajusta el candado de periodos cerrados (016) para que no estorbe el borrado
--     completo de una empresa (solo dentro de esta función).
--
-- ES IRREVERSIBLE. Para empresas reales, haz antes un respaldo desde Supabase.
-- Ejecuta DESPUÉS de las migraciones 016 y 017. Es seguro repetirla.
-- =============================================================================

begin;

do $$ begin
  if to_regprocedure('public.is_platform_admin()') is null then
    raise exception 'Primero ejecute la migración 017 (panel del administrador).';
  end if;
end $$;

-- El candado de periodos cerrados (016), con una salida solo para el borrado de una empresa.
create or replace function public.guard_closed_period()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_company uuid;
  v_dates date[];
  v_from date;
  v_to date;
begin
  -- Procesos internos del servidor (sin sesión de usuario): no se estorban.
  if auth.uid() is null then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    v_company := new.company_id;
    v_dates := array[new.date];
  elsif tg_op = 'UPDATE' then
    v_company := new.company_id;
    v_dates := array[new.date, old.date];
  else
    v_company := old.company_id;
    v_dates := array[old.date];
  end if;

  -- platform_delete_company() marca la transacción mientras borra una empresa completa.
  if tg_op = 'DELETE' and current_setting('nexotime.deleting_company', true) = v_company::text then
    return old;
  end if;

  select p.from_date, p.to_date into v_from, v_to
  from public.payroll_periods p
  where p.company_id = v_company and p.reopened_at is null
    and exists (select 1 from unnest(v_dates) d where d between p.from_date and p.to_date)
  limit 1;

  if v_from is not null then
    raise exception 'El periodo del % al % ya está cerrado: no se pueden cambiar sus checadas. Un administrador puede reabrirlo.',
      to_char(v_from, 'DD/MM/YYYY'), to_char(v_to, 'DD/MM/YYYY');
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create or replace function public.platform_delete_company(
  p_company_id uuid,
  p_name text,
  p_allow_paid boolean default false
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_company public.companies%rowtype;
  v_users uuid[];
  v_employees integer;
  v_paid numeric;
begin
  if not public.is_platform_admin() then
    raise exception 'No autorizado';
  end if;

  select * into v_company from public.companies c where c.id = p_company_id for update;
  if not found then
    raise exception 'La empresa no existe o ya fue eliminada';
  end if;
  if lower(btrim(coalesce(p_name, ''))) <> lower(btrim(v_company.name)) then
    raise exception 'El nombre no coincide con la empresa';
  end if;

  select coalesce(sum(y.amount), 0) into v_paid from public.payments y where y.company_id = p_company_id;
  if v_paid > 0 and not coalesce(p_allow_paid, false) then
    raise exception 'Esta empresa tiene pagos registrados. Confirme de forma explícita que quiere borrarla.';
  end if;

  select coalesce(array_agg(p.id), '{}') into v_users from public.profiles p where p.company_id = p_company_id;
  if exists (select 1 from public.platform_admins a where a.user_id = any (v_users)) then
    raise exception 'Esta empresa incluye un acceso de administrador de NEXOTIME. No se puede borrar.';
  end if;

  select count(*) into v_employees from public.employees e where e.company_id = p_company_id;

  perform set_config('nexotime.deleting_company', p_company_id::text, true);

  -- Todo lo de la empresa cuelga de companies con "on delete cascade".
  delete from public.companies c where c.id = p_company_id;
  -- Y sus accesos, para que los correos queden libres para volver a usarse.
  delete from auth.users u where u.id = any (v_users);

  return jsonb_build_object(
    'company', v_company.name,
    'users', coalesce(array_length(v_users, 1), 0),
    'employees', v_employees
  );
end;
$$;

revoke all on function public.platform_delete_company(uuid, text, boolean) from public, anon;
grant execute on function public.platform_delete_company(uuid, text, boolean) to authenticated;

commit;

notify pgrst, 'reload schema';

-- Comprobación: debe decir 1.
select count(*) as funcion_de_borrado
from pg_catalog.pg_proc
where proname = 'platform_delete_company' and pronamespace = 'public'::regnamespace;
