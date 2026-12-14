-- 035: cuando alguien cambia su correo (Ajustes de cuenta), el panel muestra el nuevo.
--
-- Supabase guarda el correo para entrar en auth.users; el programa lo muestra desde profiles.
-- No borra ni cambia datos al ejecutarse. Se puede ejecutar más de una vez.

begin;

create or replace function public.sync_profile_email()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = new.email where id = new.id and coalesce(new.email, '') <> '';
  return new;
end;
$$;
revoke all on function public.sync_profile_email() from public, anon, authenticated;

drop trigger if exists on_auth_email_changed on auth.users;
create trigger on_auth_email_changed
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.sync_profile_email();

-- El programa pregunta por esta función para saber si ya puede ofrecer cambiar el correo.
create or replace function public.email_change_ready()
returns boolean language sql immutable set search_path = '' as $$ select true $$;
revoke all on function public.email_change_ready() from public, anon;
grant execute on function public.email_change_ready() to authenticated;

commit;

notify pgrst, 'reload schema';

select 'Listo: ya se puede cambiar el correo en Ajustes de cuenta' as resultado;
