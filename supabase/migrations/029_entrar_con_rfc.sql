-- =============================================================================
-- NEXOTIME · 029 · Entrar al panel con el RFC de la empresa
-- =============================================================================
-- El propietario puede escribir el RFC en lugar del correo.
--   • La base devuelve el correo SOLO a quien ya sabe la contraseña: conocer el
--     RFC (que es público) no revela nada.
--   • Tope de intentos: 10 fallidos por RFC y 30 por conexión cada 15 minutos.
--     Entrar con el correo sigue funcionando aunque el RFC quede en pausa.
--
-- No cambia ni borra datos. Ejecuta DESPUÉS de la 028. Es seguro repetirla.
-- =============================================================================

begin;

create table if not exists public.login_failures (
  key text primary key,              -- huella del RFC o de la conexión
  failed integer not null default 0,
  window_start timestamptz not null default now()
);
alter table public.login_failures enable row level security;
revoke all on public.login_failures from public, anon, authenticated;

create or replace function public.company_login_email(p_rfc text, p_password text)
returns jsonb
language plpgsql security definer set search_path = extensions, public, pg_temp
as $$
declare
  v_rfc text := upper(regexp_replace(coalesce(p_rfc, ''), '[\s-]', '', 'g'));
  v_wrong constant jsonb := jsonb_build_object('ok', false, 'error', 'RFC o contraseña incorrectos.');
  v_ip text;
  v_rfc_key text;
  v_ip_key text;
  v_email text;
begin
  if v_rfc = '' or length(v_rfc) > 16 or coalesce(p_password, '') = '' or length(p_password) > 72 then
    return v_wrong;
  end if;
  v_rfc_key := 'rfc:' || encode(sha256(convert_to(v_rfc, 'UTF8')), 'hex');
  -- La dirección real la pone la red de Supabase; quien llama no la puede inventar.
  begin
    v_ip := btrim(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'cf-connecting-ip', ''));
  exception when others then
    v_ip := '';
  end;
  if v_ip <> '' then
    v_ip_key := 'ip:' || encode(sha256(convert_to(v_ip, 'UTF8')), 'hex');
  end if;

  -- Muchas pruebas a la vez contra el mismo RFC se atienden de una en una.
  perform pg_advisory_xact_lock(hashtextextended(v_rfc_key, 0));
  delete from public.login_failures f where f.window_start < now() - interval '15 minutes';
  if exists (
    select 1 from public.login_failures f
    where (f.key = v_rfc_key and f.failed >= 10) or (f.key = v_ip_key and f.failed >= 30)
  ) then
    return jsonb_build_object('ok', false, 'error', 'Demasiados intentos. Espera 15 minutos o entra con tu correo.');
  end if;

  select u.email into v_email
  from public.companies c
  join public.profiles p on p.company_id = c.id and p.role = 'owner' and p.active
  join auth.users u on u.id = p.id
  where upper(regexp_replace(coalesce(c.rfc, ''), '[\s-]', '', 'g')) = v_rfc
    and case when u.encrypted_password like '$2%'
             then u.encrypted_password = crypt(p_password, u.encrypted_password)
             else false end
  limit 1;

  if v_email is not null then
    delete from public.login_failures f where f.key = v_rfc_key;
    return jsonb_build_object('ok', true, 'email', v_email);
  end if;

  insert into public.login_failures as f (key, failed) values (v_rfc_key, 1)
  on conflict (key) do update set failed = f.failed + 1;
  if v_ip_key is not null then
    insert into public.login_failures as f (key, failed) values (v_ip_key, 1)
    on conflict (key) do update set failed = f.failed + 1;
  end if;
  return v_wrong;
end;
$$;

revoke all on function public.company_login_email(text, text) from public;
grant execute on function public.company_login_email(text, text) to anon, authenticated;

commit;

notify pgrst, 'reload schema';

-- Comprobación: debe decir "RFC o contraseña incorrectos."
select public.company_login_email('ZZZ000000ZZ0', 'prueba') ->> 'error' as prueba;
