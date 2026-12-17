-- =====================================================================
-- 35 · Quality Control: CANCELAR una solicitud de inspección
--      Ejecutar DESPUÉS de 34. Re-ejecutable.
--
-- Solo AGREGA (no borra ni modifica registros):
--   1) Columnas en inspection_requests: cancel_reason (motivo), cancelled_at, cancelled_by.
--   2) Si la tabla tiene una regla (CHECK) que limita los valores de "status", la vuelve a
--      crear con los MISMOS valores de hoy + 'cancelada'. Si no tiene, no se toca nada.
--   3) Política: solo Admin, Manager y Supervisor de la empresa pueden pasar una solicitud
--      PENDIENTE a "cancelada" (además de lo que ya permite la 34).
--   4) piece_status (ficha del QR): si la solicitud se canceló, la ficha muestra
--      "Solicitud cancelada" (sin el motivo, que es interno). Lo demás queda igual que en 31.
--   5) Lista en "Messages" los triggers de inspection_requests por si alguno bloquea el cambio.
-- =====================================================================
begin;

alter table public.inspection_requests
  add column if not exists cancel_reason text,
  add column if not exists cancelled_at  timestamptz,
  add column if not exists cancelled_by  uuid;

-- 2) CHECK de status: agrega 'cancelada' conservando los valores actuales
do $$
declare c record; vals text[]; def text;
begin
  for c in select conname, pg_get_constraintdef(oid) as def from pg_constraint
           where conrelid = 'public.inspection_requests'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) ~* '\mstatus\M' loop
    if c.def ~* '\mcancelada\M' then raise notice '2) % ya permite cancelada (sin cambios)', c.conname; continue; end if;
    select array_agg(distinct m[1]) into vals from regexp_matches(c.def, '''([^'']+)''', 'g') as m;
    if vals is null then raise notice '2) % no lista valores; se deja igual: %', c.conname, c.def; continue; end if;
    vals := vals || array['cancelada'];
    select string_agg(quote_literal(v), ', ') into def from unnest(vals) v;
    def := format('check (status is null or status in (%s))', def);
    execute format('alter table public.inspection_requests drop constraint %I', c.conname);
    execute format('alter table public.inspection_requests add constraint %I %s', c.conname, def);
    raise notice '2) % ahora permite: %', c.conname, array_to_string(vals, ', ');
  end loop;
end $$;

-- 3) Cancelar: Admin/Manager/Supervisor de la empresa, solo desde "pendiente"
create or replace function public.is_qc_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.app_role() in ('admin', 'manager', 'supervisor'), false)
$$;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'inspection_requests' and policyname = 'inspection_requests_qc_cancel') then
    create policy inspection_requests_qc_cancel on public.inspection_requests
      as permissive for update to authenticated
      using      (public.is_qc_staff() and public.in_company_write(company_id) and status = 'pendiente')
      with check (public.is_qc_staff() and public.in_company_write(company_id) and status = 'cancelada');
    raise notice '3) Política inspection_requests_qc_cancel creada';
  else raise notice '3) Política inspection_requests_qc_cancel ya existía'; end if;
end $$;

-- 4) Ficha del QR (igual que 31 + etapa "cancelada")
create or replace function public.piece_status(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  req jsonb; rec jsonb; fmt jsonb; items jsonb; by_name text; base jsonb;
begin
  select to_jsonb(r) into req from public.inspection_requests r where r.id = p_id;
  if req is null then return null; end if;

  if req->>'status' = 'cancelada' then
    return jsonb_build_object('code', req->>'code', 'created_at', req->'created_at', 'part_number', req->>'part_number',
                              'stage', 'cancelada', 'cancelled_at', req->'cancelled_at');
  end if;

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

-- 5) Diagnóstico
do $$
declare t record; n int := 0;
begin
  for t in select tgname, pg_get_triggerdef(oid) as def from pg_trigger
           where tgrelid = 'public.inspection_requests'::regclass and not tgisinternal loop
    n := n + 1; raise notice '5) Trigger en inspection_requests: % → %', t.tgname, t.def;
  end loop;
  if n = 0 then raise notice '5) inspection_requests no tiene triggers'; end if;
end $$;

notify pgrst, 'reload schema';
commit;
