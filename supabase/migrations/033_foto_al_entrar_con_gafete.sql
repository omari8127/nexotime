-- 033: la entrada con QR o código de barras también requiere foto (como ya la requería número + PIN).
--
-- Solo se exige a entradas nuevas: los registros que ya existen se pueden seguir guardando y corrigiendo.
-- Ejecutar DESPUÉS de que las tablets ya tengan la versión nueva del programa (cerrarlo y abrirlo).
-- No borra ni cambia registros. Se puede ejecutar más de una vez.

begin;

create or replace function public.check_attendance_photo()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  p jsonb;
  prev jsonb;
begin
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

commit;

select 'Listo: foto obligatoria al entrar con gafete' as resultado;
