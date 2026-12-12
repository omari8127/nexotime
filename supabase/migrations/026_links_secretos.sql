-- =============================================================================
-- NEXOTIME · 026 · Link secreto por empleado (nexotime.app/e/…)
-- =============================================================================
-- El link de cada empleado llevaba el RFC y su número a la vista, y cualquiera
-- podía cambiar el número. Ahora puede ser un código aleatorio que no dice nada:
--   • portal_links: un código por empleado. Nadie la lee ni la escribe directo.
--   • employee_link(): propietario, administrador o RH obtienen (o renuevan) el
--     código. Renovarlo anula el anterior y cierra las sesiones de esa persona.
--   • employee_link_info() / employee_portal_login_link(): el celular muestra
--     «Hola, Nombre», pide el PIN y entra con la misma función de siempre (mismos
--     bloqueos por PIN equivocado).
-- Los links anteriores (con RFC y número) siguen funcionando.
--
-- No cambia ni borra datos. Ejecuta DESPUÉS de la 024. Es seguro repetirla.
-- =============================================================================

begin;

create table if not exists public.portal_links (
  employee_id uuid primary key references public.employees (id) on delete cascade,
  code text not null unique,
  created_at timestamptz not null default now()
);
alter table public.portal_links enable row level security;
revoke all on public.portal_links from public, anon, authenticated;

create or replace function public.employee_link(p_employee_id uuid, p_renew boolean default false)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_code text;
begin
  if auth.uid() is null or not public.is_manager() then
    raise exception 'Solo propietario, administrador o RH pueden copiar el link de un empleado';
  end if;
  if not exists (
    select 1 from public.employees e
    where e.id = p_employee_id and e.company_id = public.current_company_id() and public.can_see_employee(e.id)
  ) then
    raise exception 'El empleado no existe';
  end if;

  select l.code into v_code from public.portal_links l where l.employee_id = p_employee_id;
  if v_code is null or coalesce(p_renew, false) then
    v_code := substr(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 1, 20);
    insert into public.portal_links (employee_id, code) values (p_employee_id, v_code)
    on conflict (employee_id) do update set code = excluded.code, created_at = now();
    if coalesce(p_renew, false) then
      delete from public.employee_portal_sessions s where s.employee_id = p_employee_id;
    end if;
  end if;
  return v_code;
end;
$$;

-- Lo que se ve al abrir el link, antes del PIN: solo el nombre de pila y la empresa.
create or replace function public.employee_link_info(p_code text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (
      select jsonb_build_object('ok', true, 'name', e.first_name, 'company', c.name)
      from public.portal_links l
      join public.employees e on e.id = l.employee_id
      join public.companies c on c.id = e.company_id
      where l.code = p_code and e.status = 'active' and c.portal_enabled
    ),
    jsonb_build_object('ok', false)
  )
$$;

create or replace function public.employee_portal_login_link(p_code text, p_pin text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_company_code text;
  v_number text;
  v_result jsonb;
begin
  select c.portal_code, e.employee_number into v_company_code, v_number
  from public.portal_links l
  join public.employees e on e.id = l.employee_id
  join public.companies c on c.id = e.company_id
  where l.code = p_code and e.status = 'active';
  if v_number is null then
    return jsonb_build_object('ok', false, 'error', 'Este link ya no sirve. Pide uno nuevo en tu empresa.');
  end if;

  v_result := public.employee_portal_login(v_company_code, v_number, p_pin);
  -- Con el link solo se escribe el PIN: el mensaje no habla de RFC ni de número.
  if not (v_result ->> 'ok')::boolean and v_result ->> 'error' like 'RFC de la empresa%' then
    v_result := jsonb_build_object('ok', false, 'error', 'PIN incorrecto.');
  end if;
  return v_result;
end;
$$;

revoke all on function public.employee_link(uuid, boolean) from public, anon;
grant execute on function public.employee_link(uuid, boolean) to authenticated;
revoke all on function public.employee_link_info(text) from public;
grant execute on function public.employee_link_info(text) to anon, authenticated;
revoke all on function public.employee_portal_login_link(text, text) from public;
grant execute on function public.employee_portal_login_link(text, text) to anon, authenticated;

commit;

notify pgrst, 'reload schema';

-- Comprobación: debe decir 3.
select count(*) as funciones_instaladas
from pg_catalog.pg_proc
where proname in ('employee_link', 'employee_link_info', 'employee_portal_login_link')
  and pronamespace = 'public'::regnamespace;
