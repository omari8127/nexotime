-- =============================================================================
-- NEXOTIME · 019 · Ayuda y soporte (mensajes entre las empresas y el administrador)
-- =============================================================================
-- Qué hace:
--   • Cada usuario del panel de una empresa tiene su propia conversación con
--     soporte: solo él la ve (ni sus compañeros ni otras empresas).
--   • Los administradores de la plataforma (017, con código del celular) ven todas
--     y contestan desde su panel.
--   • Funciona aunque la empresa esté vencida o suspendida, para que pueda pedir
--     ayuda. La cuenta del reloj checador no puede escribir.
--   • La tabla no se puede leer ni escribir directo desde el navegador.
--
-- No cambia ni borra datos. Ejecuta DESPUÉS de la 017. Es seguro repetirla.
-- =============================================================================

begin;

do $$ begin
  if to_regprocedure('public.is_platform_admin()') is null then
    raise exception 'Primero ejecute el archivo "Ejecutar en Supabase.sql" (el del panel) y después este.';
  end if;
end $$;

create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade, -- de quién es la conversación
  from_platform boolean not null default false,                       -- true = respuesta de soporte
  author_name text not null default '',
  body text not null check (length(body) between 1 and 2000),
  created_at timestamptz not null default clock_timestamp(),
  read_at timestamptz                                                 -- cuándo lo vio la otra parte
);

create index if not exists support_messages_user_idx on public.support_messages (user_id, created_at);

alter table public.support_messages enable row level security;
revoke all on public.support_messages from public, anon, authenticated;

-- Del lado de la empresa ------------------------------------------------------

create or replace function public.support_send(p_body text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me public.profiles%rowtype;
  v_body text := btrim(coalesce(p_body, ''));
begin
  select * into me from public.profiles p where p.id = auth.uid() and p.active;
  if not found or me.role = 'kiosk' then
    raise exception 'No autorizado';
  end if;
  if length(v_body) not between 1 and 2000 then
    raise exception 'Escribe tu mensaje (máximo 2000 letras).';
  end if;
  if (select count(*) from public.support_messages m
      where m.user_id = me.id and not m.from_platform and m.created_at > now() - interval '1 hour') >= 20 then
    raise exception 'Ya enviaste muchos mensajes. Espera un momento o llámanos.';
  end if;

  insert into public.support_messages (company_id, user_id, author_name, body)
  values (me.company_id, me.id, me.name, v_body);
end;
$$;

-- Mi conversación; al abrirla, las respuestas quedan como leídas.
create or replace function public.support_my_messages()
returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.active and p.role <> 'kiosk') then
    raise exception 'No autorizado';
  end if;

  update public.support_messages m set read_at = now()
  where m.user_id = auth.uid() and m.from_platform and m.read_at is null;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', m.id, 'from_platform', m.from_platform, 'body', m.body, 'created_at', m.created_at
    ) order by m.created_at)
    from public.support_messages m
    where m.user_id = auth.uid()
  ), '[]'::jsonb);
end;
$$;

create or replace function public.support_unread()
returns integer
language sql security definer stable set search_path = ''
as $$
  select count(*)::integer from public.support_messages m
  where m.user_id = auth.uid() and m.from_platform and m.read_at is null
$$;

-- Del lado del administrador de la plataforma ---------------------------------

create or replace function public.platform_support_threads()
returns jsonb
language plpgsql security definer stable set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'No autorizado';
  end if;

  return coalesce((
    select jsonb_agg(row_to_json(t) order by (t.unread > 0) desc, t.last_at desc)
    from (
      select
        m.user_id,
        c.name as company_name,
        p.name as user_name,
        p.email as user_email,
        max(m.created_at) as last_at,
        (array_agg(m.body order by m.created_at desc))[1] as last_body,
        count(*) filter (where not m.from_platform and m.read_at is null) as unread
      from public.support_messages m
      join public.companies c on c.id = m.company_id
      left join public.profiles p on p.id = m.user_id
      group by m.user_id, c.name, p.name, p.email
    ) t
  ), '[]'::jsonb);
end;
$$;

create or replace function public.platform_support_thread(p_user_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'No autorizado';
  end if;

  update public.support_messages m set read_at = now()
  where m.user_id = p_user_id and not m.from_platform and m.read_at is null;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', m.id, 'from_platform', m.from_platform, 'body', m.body,
      'created_at', m.created_at, 'author_name', m.author_name
    ) order by m.created_at)
    from public.support_messages m
    where m.user_id = p_user_id
  ), '[]'::jsonb);
end;
$$;

create or replace function public.platform_support_reply(p_user_id uuid, p_body text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_company uuid;
  v_body text := btrim(coalesce(p_body, ''));
begin
  if not public.is_platform_admin() then
    raise exception 'No autorizado';
  end if;
  if length(v_body) not between 1 and 2000 then
    raise exception 'Escriba la respuesta (máximo 2000 letras).';
  end if;
  select p.company_id into v_company from public.profiles p where p.id = p_user_id;
  if v_company is null then
    raise exception 'Ese usuario ya no existe';
  end if;

  insert into public.support_messages (company_id, user_id, from_platform, author_name, body)
  values (v_company, p_user_id, true, coalesce((select u.email from auth.users u where u.id = auth.uid()), ''), v_body);
end;
$$;

revoke all on function public.support_send(text) from public, anon;
revoke all on function public.support_my_messages() from public, anon;
revoke all on function public.support_unread() from public, anon;
revoke all on function public.platform_support_threads() from public, anon;
revoke all on function public.platform_support_thread(uuid) from public, anon;
revoke all on function public.platform_support_reply(uuid, text) from public, anon;
grant execute on function public.support_send(text) to authenticated;
grant execute on function public.support_my_messages() to authenticated;
grant execute on function public.support_unread() to authenticated;
grant execute on function public.platform_support_threads() to authenticated;
grant execute on function public.platform_support_thread(uuid) to authenticated;
grant execute on function public.platform_support_reply(uuid, text) to authenticated;

commit;

notify pgrst, 'reload schema';

-- Comprobación: debe decir 6.
select count(*) as funciones_de_soporte from pg_catalog.pg_proc
where pronamespace = 'public'::regnamespace and (proname like 'support\_%' or proname like 'platform\_support\_%');
