-- 034: la empresa puede apagar la foto del reloj checador (Configuración → Métodos de registro).
--
-- La foto sigue siendo obligatoria para todas las empresas, salvo la que la apague.
-- No borra ni cambia registros ni fotos. Se puede ejecutar más de una vez.
-- El portal del celular del empleado sigue pidiendo foto siempre.

begin;

create or replace function public.check_attendance_photo()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  p jsonb;
  prev jsonb;
begin
  -- Solo la empresa que la apagó a propósito; sin ese ajuste, todo igual que antes.
  if exists (select 1 from public.companies c
    where c.id = new.company_id and c.attendance_settings -> 'checkin' ->> 'photo' = 'false') then
    return new;
  end if;

  select a.punches into prev
  from public.attendance_records a
  where a.employee_id = new.employee_id and a.date = new.date;

  for p in select value from jsonb_array_elements(new.punches) loop
    if p->>'type' = 'entry' and p->>'method' in ('employee_number', 'pin', 'qr', 'barcode') then
      -- Ya estaba guardada tal cual, o el día ya tenía una entrada anterior sin foto: se conserva.
      if prev is not null and (
           prev @> jsonb_build_array(p)
           or exists (select 1 from jsonb_array_elements(prev) q
                      where q->>'type' = 'entry' and q->'photoEvidence' is null)
         ) then
        continue;
      end if;
      if not exists (select 1 from public.attendance_photos f
        where f.id::text = p->'photoEvidence'->>'id' and f.company_id = new.company_id
          and f.employee_id = new.employee_id and f.attendance_date = new.date
          and f.captured_at = (p->'photoEvidence'->>'capturedAt')::timestamptz) then
        raise exception 'La entrada requiere foto de evidencia';
      end if;
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function public.check_attendance_photo() from public, anon;

-- El programa pregunta por esta función para saber si ya puede ofrecer apagar la foto.
create or replace function public.photo_switch_ready()
returns boolean language sql immutable set search_path = '' as $$ select true $$;
revoke all on function public.photo_switch_ready() from public, anon;
grant execute on function public.photo_switch_ready() to authenticated;

commit;

notify pgrst, 'reload schema';

select 'Listo: ya se puede apagar la foto en Métodos de registro' as resultado;
