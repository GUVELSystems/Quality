-- =====================================================================
-- 31 · Quality Control: equipo de medición, condiciones ambientales y
--      globos del Kiosko. Ejecutar DESPUÉS de 30. Re-ejecutable.
--
-- Solo AGREGA (no borra ni modifica registros):
--   1) inspection_format_items.gauge   → "Equipo de medición" de cada característica
--   2) inspection_records.temperature  → temperatura (°C) al medir
--      inspection_records.humidity     → humedad relativa (%) al medir
--   3) Función pública inspection_kiosk_balloons(slug, formato): el Kiosko muestra
--      los globos del número de parte (solo No. y descripción; formatos ACTIVOS de
--      esa empresa). No expone tolerancias, nominales ni registros.
--   4) Vuelve a crear piece_status (ficha del QR) para que el PDF público incluya
--      el equipo, la temperatura y la humedad.
-- =====================================================================
begin;

alter table public.inspection_format_items add column if not exists gauge text;
alter table public.inspection_records
  add column if not exists temperature numeric,
  add column if not exists humidity    numeric;

create or replace function public.inspection_kiosk_balloons(p_slug text, p_format_id uuid)
returns table (balloon_no text, description text)
language sql stable security definer set search_path = public as $$
  select i.balloon_no::text, i.description::text
    from public.inspection_format_items i
    join public.inspection_formats f on f.id = i.format_id
   where f.id = p_format_id
     and coalesce(f.active, true)
     and f.company_id = public.company_id_by_slug(p_slug)
   order by i.position nulls last, i.balloon_no
$$;
revoke all on function public.inspection_kiosk_balloons(text, uuid) from public;
grant execute on function public.inspection_kiosk_balloons(text, uuid) to anon, authenticated;

create or replace function public.piece_status(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  req jsonb; rec jsonb; fmt jsonb; items jsonb; by_name text; base jsonb;
begin
  select to_jsonb(r) into req from public.inspection_requests r where r.id = p_id;
  if req is null then return null; end if;

  select to_jsonb(x) into rec from public.inspection_records x
   where x.request_id = p_id or x.id = nullif(req->>'record_id', '')::uuid
   order by (to_jsonb(x)->>'created_at') desc nulls last limit 1;

  base := jsonb_build_object(
    'code', req->>'code', 'created_at', req->'created_at', 'part_number', req->>'part_number',
    'stage', case when rec is null then 'registrado'
                  when rec->>'status' = 'enviado' then 'resultados'
                  else 'en_inspeccion' end);
  if rec is null or rec->>'status' is distinct from 'enviado' then return base; end if;

  select to_jsonb(f) into fmt from public.inspection_formats f where f.id = nullif(rec->>'format_id', '')::uuid;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', i->'id', 'position', i->'position', 'balloon_no', i->'balloon_no', 'description', i->'description',
           'item_type', i->'item_type', 'tolerance_type', i->'tolerance_type', 'nominal', i->'nominal',
           'tol_plus', i->'tol_plus', 'tol_minus', i->'tol_minus', 'usl', i->'usl', 'lsl', i->'lsl', 'gauge', i->'gauge')
         order by (i->>'position')::numeric nulls last), '[]'::jsonb)
    into items
    from (select to_jsonb(it) i from public.inspection_format_items it where it.format_id = nullif(rec->>'format_id', '')::uuid) s;
  select full_name into by_name from public.profiles where id = nullif(rec->>'sent_by', '')::uuid;

  return base || jsonb_build_object(
    'format_code', fmt->>'code',
    'sent_by_name', by_name,
    'items', items,
    'record', jsonb_build_object(
      'code', rec->>'code', 'part_number', rec->>'part_number', 'part_name', rec->>'part_name',
      'lot_number', rec->>'lot_number', 'quantity', rec->'quantity', 'measurements', rec->'measurements',
      'overall_result', rec->>'overall_result', 'sent_at', rec->'sent_at', 'status', rec->>'status',
      'temperature', rec->'temperature', 'humidity', rec->'humidity', 'edited_at', rec->'edited_at'),
    'request', jsonb_build_object(
      'created_at', req->'created_at', 'requester_name', req->>'requester_name', 'service_type', req->>'service_type',
      'shift', req->>'shift', 'purchase_order', req->>'purchase_order', 'operation_no', req->>'operation_no'));
end $$;

revoke all on function public.piece_status(uuid) from public;
grant execute on function public.piece_status(uuid) to anon, authenticated;


notify pgrst, 'reload schema';
commit;