-- =====================================================================
-- 30 · Quality Control: corrección de Registros ya enviados (solo administrador)
--
-- Solo AGREGA:
--   1) Columnas para el historial: edited_at, edited_by, edit_log (lista de correcciones
--      con fecha, quién, motivo y qué valores cambiaron). Los registros actuales quedan
--      con edit_log = [] y lo demás vacío.
--   2) Una política adicional de UPDATE: un administrador puede corregir registros de SU
--      empresa. Las políticas que ya existen no se tocan (las políticas se suman con OR,
--      así que nadie pierde permisos y solo el administrador gana éste).
--   3) Lista (en "Messages") los triggers que tenga la tabla, por si alguno bloquea
--      cambios a registros enviados.
--
-- Es re-ejecutable. No borra ni modifica registros.
-- =====================================================================
begin;

alter table public.inspection_records
  add column if not exists edited_at timestamptz,
  add column if not exists edited_by uuid,
  add column if not exists edit_log  jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'inspection_records'
                 and policyname = 'inspection_records_admin_correct') then
    create policy inspection_records_admin_correct on public.inspection_records
      as permissive for update to authenticated
      using      (public.is_admin() and company_id = public.my_company())
      with check (public.is_admin() and company_id = public.my_company());
    raise notice '2) Política inspection_records_admin_correct creada';
  else
    raise notice '2) Política inspection_records_admin_correct ya existía (sin cambios)';
  end if;
end $$;

do $$
declare t record; n int := 0;
begin
  for t in select tgname, pg_get_triggerdef(oid) as def from pg_trigger
           where tgrelid = 'public.inspection_records'::regclass and not tgisinternal loop
    n := n + 1; raise notice '3) Trigger en inspection_records: % → %', t.tgname, t.def;
  end loop;
  if n = 0 then raise notice '3) inspection_records no tiene triggers'; end if;
end $$;

notify pgrst, 'reload schema';
commit;
