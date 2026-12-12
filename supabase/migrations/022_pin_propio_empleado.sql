-- =============================================================================
-- NEXOTIME · 022 · Cada empleado elige su propio PIN
-- =============================================================================
-- Qué hace:
--   • El empleado puede cambiar su PIN desde el portal del celular (pide el PIN
--     actual; con 5 fallos se bloquea igual que al entrar).
--   • El PIN debe tener 4 números y no ser fácil de adivinar (0000, 1234, 4321,
--     1111, 2580, su propio número de empleado...).
--   • employees.pin_changed_at guarda cuándo lo eligió. Si un administrador
--     vuelve a escribir el PIN, se borra y al empleado se le invita a elegir el suyo.
--
-- No cambia ni borra datos. Ejecuta DESPUÉS de la 021. Es seguro repetirla.
-- =============================================================================

begin;

alter table public.employees add column if not exists pin_changed_at timestamptz;
grant select (pin_changed_at) on public.employees to authenticated;

-- Un PIN que pone un administrador no cuenta como "elegido por el empleado".
create or replace function public.employees_pin_reset()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.pin is distinct from old.pin and new.pin_changed_at is not distinct from old.pin_changed_at then
    new.pin_changed_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists employees_pin_reset on public.employees;
create trigger employees_pin_reset
  before update of pin on public.employees
  for each row execute function public.employees_pin_reset();

-- Por qué un PIN no sirve (null = sirve). Se usa dentro de las funciones de abajo.
create or replace function public.pin_problem(p_pin text, p_employee_number text, p_current text)
returns text
language plpgsql immutable set search_path = ''
as $$
declare
  v_digits text := regexp_replace(coalesce(p_employee_number, ''), '\D', '', 'g');
begin
  if p_pin is null or p_pin !~ '^\d{4}$' then
    return 'El PIN debe tener exactamente 4 números.';
  end if;
  if p_pin = p_current then
    return 'Elige un PIN distinto al actual.';
  end if;
  if p_pin ~ '^(\d)\1{3}$'
     or position(p_pin in '0123456789') > 0
     or position(p_pin in '9876543210') > 0
     or p_pin in ('1212', '2121', '1122', '2211', '1313', '2580', '0852', '1357', '2468', '1004') then
    return 'Ese PIN es muy fácil de adivinar (como 1234 o 0000). Elige otro.';
  end if;
  if v_digits <> '' and right(lpad(v_digits, 4, '0'), 4) = p_pin then
    return 'No uses tu número de empleado como PIN.';
  end if;
  return null;
end;
$$;

revoke all on function public.pin_problem(text, text, text) from public, anon, authenticated;

create or replace function public.employee_portal_change_pin(p_token text, p_old_pin text, p_new_pin text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  s public.employee_portal_sessions%rowtype := public.employee_portal_session(p_token);
  v_employee public.employees%rowtype;
  v_key text;
  v_attempt public.employee_portal_attempts%rowtype;
  v_problem text;
  v_minutes integer;
begin
  select * into v_employee from public.employees e where e.id = s.employee_id for update;
  v_key := 'id:' || v_employee.id::text;

  -- Los intentos se cuentan junto con los de entrar: es el mismo secreto.
  insert into public.employee_portal_attempts (company_id, employee_key)
  values (s.company_id, v_key)
  on conflict (company_id, employee_key) do nothing;
  select * into v_attempt
  from public.employee_portal_attempts a
  where a.company_id = s.company_id and a.employee_key = v_key
  for update;

  if v_attempt.locked_until is not null and v_attempt.locked_until > now() then
    v_minutes := greatest(1, ceil(extract(epoch from (v_attempt.locked_until - now())) / 60)::integer);
    return jsonb_build_object('ok', false,
      'error', format('Demasiados intentos. Espera %s min e inténtalo de nuevo.', v_minutes));
  end if;

  if coalesce(v_employee.pin, '') = '' or v_employee.pin <> coalesce(p_old_pin, '') then
    update public.employee_portal_attempts a
    set failed_count = case when a.failed_count + 1 >= 5 then 0 else a.failed_count + 1 end,
        lock_count = case when a.failed_count + 1 >= 5 then least(a.lock_count + 1, 6) else a.lock_count end,
        locked_until = case
          when a.failed_count + 1 >= 5
            then now() + make_interval(mins => least(15 * (4 ^ a.lock_count)::integer, 1440))
          else null
        end,
        updated_at = now()
    where a.company_id = s.company_id and a.employee_key = v_key;
    return jsonb_build_object('ok', false, 'error', 'El PIN actual no es correcto.');
  end if;

  v_problem := public.pin_problem(p_new_pin, v_employee.employee_number, v_employee.pin);
  if v_problem is not null then
    return jsonb_build_object('ok', false, 'error', v_problem);
  end if;

  update public.employees e
  set pin = p_new_pin, pin_changed_at = now()
  where e.id = v_employee.id;

  delete from public.employee_portal_attempts a
  where a.company_id = s.company_id and a.employee_key = v_key;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.employee_portal_change_pin(text, text, text) from public;
grant execute on function public.employee_portal_change_pin(text, text, text) to anon, authenticated;

commit;

notify pgrst, 'reload schema';

-- Comprobación: debe decir 1.
select count(*) as funcion_lista from pg_catalog.pg_proc
where pronamespace = 'public'::regnamespace and proname = 'employee_portal_change_pin';
