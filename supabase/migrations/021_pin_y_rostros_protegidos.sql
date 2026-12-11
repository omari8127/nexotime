-- =============================================================================
-- NEXOTIME · 021 · PIN y credenciales de los empleados: solo quien las necesita
-- =============================================================================
-- Problema: cualquier usuario del panel (por ejemplo un supervisor) podía leer
-- el PIN, el código del QR/código de barras y los datos faciales de todos los
-- empleados que podía ver.
--
-- Ahora esos dos campos (employees.pin y employees.identifications) ya no se
-- pueden leer directo de la tabla. Se piden con la función panel_employees(),
-- que los entrega SOLO a propietario, administrador, RH y a la cuenta del reloj
-- checador (la tablet los necesita para validar la checada). Supervisores y
-- empleados reciben a las mismas personas, pero sin esos dos campos.
--
-- No cambia ni borra datos. Escribir (alta/edición de empleados) sigue igual.
-- Ejecuta DESPUÉS de la 018. Es seguro repetirla.
--
-- Si algún día se agrega una columna nueva a employees que deba poder leerse
-- directo, hay que darle: grant select (columna) on public.employees to authenticated;
-- (la app no lo necesita: lee a los empleados con panel_employees()).
-- =============================================================================

begin;

do $$
declare
  cols text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'employees'
    and column_name not in ('pin', 'identifications');

  execute 'revoke select on public.employees from authenticated, anon';
  execute format('grant select (%s) on public.employees to authenticated', cols);
end $$;

create or replace function public.panel_employees()
returns jsonb
language plpgsql security definer stable set search_path = ''
as $$
declare
  v_role text := public.current_role();
  v_company uuid := public.current_company_id();
  v_secrets boolean;
begin
  if v_company is null then
    raise exception 'No autorizado';
  end if;
  v_secrets := v_role in ('owner', 'admin', 'hr', 'kiosk');

  return coalesce((
    select jsonb_agg(
      case when v_secrets then to_jsonb(e) else to_jsonb(e) - 'pin' - 'identifications' end
      order by e.employee_number
    )
    from public.employees e
    where e.company_id = v_company and public.can_see_employee(e.id)
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.panel_employees() from public, anon;
grant execute on function public.panel_employees() to authenticated;

commit;

notify pgrst, 'reload schema';

-- Comprobación: debe decir 1.
select count(*) as funcion_lista from pg_catalog.pg_proc
where pronamespace = 'public'::regnamespace and proname = 'panel_employees';
