-- =============================================================================
-- NEXOTIME · 030 · Poner contraseña nueva a un cliente desde tu panel
-- =============================================================================
--   • Solo el administrador de la plataforma, con el código del celular en la
--     sesión. Cambia la contraseña del propietario de la empresa.
--   • Queda anotado en la auditoría de esa empresa.
--   • Quita la pausa de intentos fallidos del RFC, para que entre de inmediato.
--
-- No cierra las sesiones que ya estén abiertas. No borra datos.
-- Ejecuta DESPUÉS de la 029. Es seguro repetirla.
-- =============================================================================

begin;

create or replace function public.platform_set_owner_password(p_company_id uuid, p_password text)
returns jsonb
language plpgsql security definer set search_path = extensions, public, pg_temp
as $$
declare
  v_id uuid;
  v_email text;
  v_name text;
  v_rfc text;
begin
  if not public.is_platform_admin() then
    raise exception 'No autorizado';
  end if;
  if length(coalesce(p_password, '')) < 8 or octet_length(p_password) > 72 then
    raise exception 'La contraseña debe tener de 8 a 72 caracteres';
  end if;

  select u.id, u.email, p.name, c.rfc into v_id, v_email, v_name, v_rfc
  from public.companies c
  join public.profiles p on p.company_id = c.id and p.role = 'owner'
  join auth.users u on u.id = p.id
  where c.id = p_company_id
  order by p.created_at
  limit 1;
  if v_id is null then
    raise exception 'Esa empresa no tiene propietario';
  end if;
  -- La cuenta de otro administrador de la plataforma no se toca desde aquí.
  if v_id <> auth.uid() and exists (select 1 from public.platform_admins a where a.user_id = v_id) then
    raise exception 'Esa cuenta es de un administrador de la plataforma';
  end if;

  update auth.users
  set encrypted_password = crypt(p_password, gen_salt('bf', 10)), updated_at = now()
  where id = v_id;

  delete from public.login_failures
  where key = 'rfc:' || encode(sha256(convert_to(upper(regexp_replace(coalesce(v_rfc, ''), '[\s-]', '', 'g')), 'UTF8')), 'hex');

  insert into public.audit_log (company_id, actor_name, actor_role, action, entity_type, entity_id, entity_label, reason)
  values (p_company_id, 'Proveedor NEXOTIME', 'owner', 'settings.update', 'User', v_id::text, v_name,
          'El proveedor puso una contraseña nueva a esta cuenta');

  return jsonb_build_object('email', v_email, 'rfc', v_rfc);
end;
$$;

revoke all on function public.platform_set_owner_password(uuid, text) from public, anon;
grant execute on function public.platform_set_owner_password(uuid, text) to authenticated;

commit;

notify pgrst, 'reload schema';

-- Comprobación: debe decir 1 y 0.
select
  count(*) as instalada,
  count(*) filter (where has_function_privilege('anon', p.oid, 'execute')) as abierta_sin_sesion
from pg_catalog.pg_proc p
where p.pronamespace = 'public'::regnamespace and p.proname = 'platform_set_owner_password';
