-- =====================================================================
-- 34 · Quality Control: el Supervisor puede trabajar y ENVIAR los dimensionales
--
-- Problema: al dar «Confirmar y enviar» un Supervisor veía "No tienes permisos para
-- realizar esta acción". Las reglas de las tablas de inspección se crearon antes de que
-- existiera el rol Supervisor (26) y solo dejan escribir a Admin/Manager.
--
-- Solo AGREGA (las políticas se suman con OR; nadie pierde permisos):
--   1) Función is_qc_staff() = admin, manager o supervisor activos (los mismos roles que
--      la app deja entrar a Quality Control).
--   2) Políticas adicionales para esos roles, solo dentro de SU empresa:
--        inspection_formats / inspection_format_items / inspection_requests → leer, crear, editar
--        inspection_format_items → además borrar características (editor del formato)
--        inspection_records → leer, crear y editar MIENTRAS NO esté enviado (al confirmarlo
--        puede pasarlo a "enviado"; corregir uno ya enviado sigue siendo solo del admin, 30).
--   3) Lista en "Messages" las políticas RESTRICTIVAS y los triggers de esas tablas, por si
--      alguno sigue bloqueando (mándame ese texto si el problema persiste).
--
-- Es re-ejecutable. No borra ni modifica registros.
-- =====================================================================
begin;

create or replace function public.is_qc_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.app_role() in ('admin', 'manager', 'supervisor'), false)
$$;
grant execute on function public.is_qc_staff() to authenticated;

do $$
declare
  t text; has_co boolean; cond_r text; cond_w text; n int := 0;
begin
  foreach t in array array['inspection_formats', 'inspection_format_items', 'inspection_requests', 'inspection_records'] loop
    if to_regclass('public.' || t) is null then raise notice '2) % no existe (se omite)', t; continue; end if;
    select exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = t and column_name = 'company_id') into has_co;
    if has_co then
      cond_r := 'public.is_qc_staff() and public.in_company(company_id)';
      cond_w := 'public.is_qc_staff() and public.in_company_write(company_id)';
    elsif t = 'inspection_format_items' and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = t and column_name = 'format_id') then
      cond_r := 'public.is_qc_staff() and exists (select 1 from public.inspection_formats f where f.id = format_id and public.in_company(f.company_id))';
      cond_w := 'public.is_qc_staff() and exists (select 1 from public.inspection_formats f where f.id = format_id and public.in_company_write(f.company_id))';
    else
      raise notice '2) % no tiene company_id (se omite por seguridad)', t; continue;
    end if;

    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_qc_select') then
      execute format('create policy %I on public.%I as permissive for select to authenticated using (%s)', t || '_qc_select', t, cond_r); n := n + 1;
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_qc_insert') then
      execute format('create policy %I on public.%I as permissive for insert to authenticated with check (%s)', t || '_qc_insert', t, cond_w); n := n + 1;
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_qc_update') then
      if t = 'inspection_records' and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = t and column_name = 'status') then
        -- solo mientras no esté enviado; el nuevo valor sí puede ser "enviado" (eso es confirmar)
        execute format('create policy %I on public.%I as permissive for update to authenticated using (%s and status is distinct from %L) with check (%s)', t || '_qc_update', t, cond_w, 'enviado', cond_w);
      else
        execute format('create policy %I on public.%I as permissive for update to authenticated using (%s) with check (%s)', t || '_qc_update', t, cond_w, cond_w);
      end if;
      n := n + 1;
    end if;
    if t = 'inspection_format_items' and not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_qc_delete') then
      execute format('create policy %I on public.%I as permissive for delete to authenticated using (%s)', t || '_qc_delete', t, cond_w); n := n + 1;
    end if;
  end loop;
  raise notice '2) Políticas de Quality Control creadas en esta corrida: %', n;
end $$;

-- 3) Diagnóstico: lo que todavía podría bloquear (políticas restrictivas y triggers)
do $$
declare p record; k int := 0;
begin
  for p in select tablename, policyname, cmd, qual, with_check from pg_policies
           where schemaname = 'public' and tablename like 'inspection%' and permissive = 'RESTRICTIVE' loop
    k := k + 1; raise notice '3) RESTRICTIVA % · % (%): using=% check=%', p.tablename, p.policyname, p.cmd, p.qual, p.with_check;
  end loop;
  if k = 0 then raise notice '3) No hay políticas restrictivas en las tablas de inspección'; end if;
  for p in select c.relname as tablename, t.tgname, pg_get_triggerdef(t.oid) as def from pg_trigger t join pg_class c on c.oid = t.tgrelid
           join pg_namespace s on s.oid = c.relnamespace
           where s.nspname = 'public' and c.relname like 'inspection%' and not t.tgisinternal loop
    raise notice '3) Trigger en %: % → %', p.tablename, p.tgname, p.def;
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;
