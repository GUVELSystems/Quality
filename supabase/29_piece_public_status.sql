-- =====================================================================
-- GUVEL Quality · Estado público de una pieza (ficha del QR del Kiosko)
-- Ejecutar DESPUÉS de 28. Re-ejecutable. No toca registros.
--
-- La ficha pública (pieza.html) ya no solo muestra lo que viaja en el QR:
-- pregunta el estado de la solicitud y, si Calidad ya ENVIÓ el resultado,
-- recibe lo necesario para descargar el PDF del Registro.
--
-- Seguridad:
--  · Solo se consulta por el id de la solicitud (UUID aleatorio que viaja en
--    el QR de la etiqueta). Por folio (SOL-2026-0001) NO, para que nadie
--    pueda recorrer folios consecutivos.
--  · Quien tenga la etiqueta (o una foto del QR) puede ver el resultado de
--    ESA pieza; nada más. No devuelve correos, comentarios ni destinatarios.
--  · Los resultados solo se entregan cuando el Registro está "enviado".
-- =====================================================================
begin;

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

commit;
