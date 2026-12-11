-- =============================================================================
-- NEXOTIME · 018 · Accesos dados de baja y registro público cerrado
-- =============================================================================
-- Qué hace:
--   • Un usuario desactivado deja de pertenecer a su empresa para la base de datos:
--     ya no puede leer ni cambiar su configuración. (Antes sí podía.)
--   • Nadie puede crear una empresa por su cuenta: las das de alta desde tu panel.
--     Para reabrir el registro público:
--       grant execute on function public.create_company_and_owner(text, text, text) to authenticated;
--     y poner PUBLIC_SIGNUP = true en src/data/signup.ts.
--
-- No cambia ni borra datos. Es seguro repetirla.
-- =============================================================================

begin;

create or replace function public.current_company_id()
returns uuid
language sql security definer stable set search_path = public
as $$ select company_id from public.profiles where id = auth.uid() and active $$;

create or replace function public.current_role()
returns text
language sql security definer stable set search_path = public
as $$ select role from public.profiles where id = auth.uid() and active $$;

revoke execute on function public.create_company_and_owner(text, text, text) from public, anon, authenticated;

commit;

notify pgrst, 'reload schema';
