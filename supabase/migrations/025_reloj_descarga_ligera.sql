-- =============================================================================
-- NEXOTIME · 025 · El reloj checador solo descarga lo que cambió
-- =============================================================================
-- Antes el reloj volvía a bajar toda la empresa cada 5 minutos, casi siempre sin
-- cambios, y eso gasta la transferencia del plan de Supabase.
--
-- company_data_version(desde) responde con dos "huellas" (texto corto):
--   • people: empresa, sucursales, horarios, empleados (con PIN y rostro),
--     dispositivos, incidencias y el perfil de quien pregunta;
--   • recent: las checadas desde la fecha indicada.
-- El reloj compara con las anteriores y descarga solo la parte que cambió.
--
-- Solo lee. No cambia ni borra datos. Sin ella, la app sigue como antes.
-- Ejecuta DESPUÉS de las migraciones anteriores. Es segura de repetir.
-- =============================================================================

begin;

create or replace function public.company_data_version(p_since date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v uuid := public.current_company_id(); -- null si no hay sesión o el usuario está desactivado
begin
  if v is null or p_since is null then
    return null;
  end if;

  return jsonb_build_object(
    'company', v,
    'people', md5(concat_ws('#',
      (select md5(c::text) from public.companies c where c.id = v),
      (select md5(coalesce(string_agg(md5(b::text), '' order by b.id), '')) from public.branches b where b.company_id = v),
      (select md5(coalesce(string_agg(md5(s::text), '' order by s.id), '')) from public.schedules s where s.company_id = v),
      (select md5(coalesce(string_agg(md5(e::text), '' order by e.id), '')) from public.employees e where e.company_id = v),
      (select md5(coalesce(string_agg(md5(d::text), '' order by d.id), '')) from public.devices d where d.company_id = v),
      (select md5(coalesce(string_agg(md5(i::text), '' order by i.id), '')) from public.incidencias i where i.company_id = v),
      (select md5(concat_ws('|', p.role, p.active, p.name, array_to_string(p.branch_ids, ',')))
         from public.profiles p where p.id = auth.uid())
    )),
    'recent', (
      select md5(coalesce(string_agg(md5(a::text), '' order by a.id), ''))
      from public.attendance_records a
      where a.company_id = v and a.date >= p_since
    )
  );
end;
$$;

revoke all on function public.company_data_version(date) from public, anon;
grant execute on function public.company_data_version(date) to authenticated;

commit;

notify pgrst, 'reload schema';

-- Comprobación: debe decir 1.
select count(*) as instalada
from pg_catalog.pg_proc
where proname = 'company_data_version' and pronamespace = 'public'::regnamespace;
