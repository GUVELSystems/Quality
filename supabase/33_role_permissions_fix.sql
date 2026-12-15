-- =====================================================================
-- 33 · Permisos por rol: correcciones (revisión de diciembre 2026)
-- ---------------------------------------------------------------------
-- Ejecutar DESPUÉS de 28 (y de 30–32 si los vas a usar). Re-ejecutable.
-- No borra ni modifica registros. Va en una transacción: si algo falla,
-- no se aplica nada.
--
--  1) Trasladar: quien traslada seguía sin poder "ver" el hallazgo después
--     del cambio y la base rechazaba el guardado ("No tienes permisos").
--     → AGREGA lectura del hallazgo a quien lo trasladó.
--  2) Auditor / Supervisor necesitan LEER los catálogos para ejecutar una
--     auditoría y levantar hallazgos (formato y preguntas, clases, áreas,
--     responsables por nivel, procesos, clientes, normas, plantillas CAPA).
--     → AGREGA solo lectura para el personal (escribir sigue siendo de
--       Manager / Administrador).
--  3) Seguridad: un usuario podía cambiar en su PROPIO perfil su empresa o
--     su rol de plataforma (super admin / soporte) desde la API.
--     → Solo el backend o un Super Admin pueden cambiar esas columnas.
--  4) Seguridad: cualquier miembro podía aprobar el acceso de Soporte.
--     → Solo un Administrador de la empresa (o Super Admin), como en la app.
--  5) Evidencias: cualquier auditor podía borrar evidencias de otros.
--     → Borra el Manager/Admin o quien la subió (igual que en la app).
--     Además se permiten adjuntos de Quality Control (dibujo del formato
--     e imágenes del registro), si la restricción de tipos no los incluía.
--  6) Historial de hallazgos (finding_events): ya no se puede editar ni
--     borrar desde la app; solo agregar.
--  7) Flujo de hallazgos: no se puede "reiniciar" el contador de traslado
--     ni nombrarse revisor de su propio reporte.
--  8) Diagnóstico (solo lectura): lista las políticas de las tablas de
--     Quality Control, que no están en el repositorio.
-- =====================================================================
begin;

-- 1) Trasladar: quien lo trasladó lo sigue viendo -------------------------
drop policy if exists findings_select_transferred on public.findings;
create policy findings_select_transferred on public.findings for select to authenticated
  using (public.in_company(company_id) and transferred_from = auth.uid());

-- 2) Catálogos: lectura para el personal (solo tablas que existan y tengan company_id)
do $$
declare t text;
begin
  foreach t in array array[
    'forms','form_items','finding_classes','lpa_levels','areas','area_level_owners','processes',
    'clients','classifications','standards','capa_templates','rca_templates','app_settings'
  ] loop
    if to_regclass('public.' || t) is null then raise notice '2) % no existe: se omite', t; continue; end if;
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = t and column_name = 'company_id') then
      raise notice '2) % no tiene company_id: se omite', t; continue;
    end if;
    execute format('drop policy if exists %1$s_select_staff on public.%1$s', t);
    execute format('create policy %1$s_select_staff on public.%1$s for select to authenticated using (public.is_staff() and public.in_company(company_id))', t);
    raise notice '2) %: lectura para el personal', t;
  end loop;
end $$;

-- 3) Perfil: empresa y rol de plataforma protegidos -----------------------
create or replace function public.protect_profile_columns()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- auth.uid() es NULL cuando escribe el backend (service role / SQL Editor): eso sí se permite.
  if auth.uid() is null then return new; end if;
  -- Rol y estado: solo un administrador (regla original)
  if (new.role is distinct from old.role or new.active is distinct from old.active) and not public.is_admin() then
    raise exception 'Solo un administrador puede cambiar rol o estado';
  end if;
  -- Empresa y rol de plataforma: nunca desde la app, salvo un Super Admin
  if (new.company_id is distinct from old.company_id
      or new.platform_role is distinct from old.platform_role
      or (to_jsonb(new) -> 'super_admin') is distinct from (to_jsonb(old) -> 'super_admin'))
     and not public.is_super_admin() then
    raise exception 'No se puede cambiar la empresa ni el rol de plataforma de un usuario desde la aplicación';
  end if;
  return new;
end $$;

-- 4) Acceso de Soporte: lo aprueba/rechaza/revoca un Administrador ---------
drop policy if exists support_grants_update on public.support_grants;
create policy support_grants_update on public.support_grants for update to authenticated
  using (public.is_super_admin() or (public.is_admin() and company_id = public.my_company()))
  with check (public.is_super_admin() or (public.is_admin() and company_id = public.my_company()));

-- 5) Evidencias ------------------------------------------------------------
-- 5a) Tipos de adjunto: agrega los de Quality Control conservando los que ya existan
do $$
declare def text; vals text;
begin
  select pg_get_constraintdef(oid) into def from pg_constraint
   where conrelid = 'public.attachments'::regclass and contype = 'c' and conname = 'attachments_entity_check';
  if def is null then raise notice '5a) attachments: sin restricción de tipo (sin cambios)';
  elsif def like '%inspection_format%' and def like '%inspection_record%' then raise notice '5a) attachments: ya permite Quality Control (sin cambios)';
  else
    select string_agg(quote_literal(e), ',') into vals from (
      select unnest(array['finding','audit','notification','inspection_format','inspection_record']) e
      union select distinct entity from public.attachments) s;
    alter table public.attachments drop constraint attachments_entity_check;
    execute format('alter table public.attachments add constraint attachments_entity_check check (entity in (%s))', vals);
    raise notice '5a) attachments: tipos permitidos → %', vals;
  end if;
end $$;
-- 5b) Borrar: Manager/Admin, o quien la subió. Agregar y editar: el personal (como antes)
drop policy if exists attachments_write on public.attachments;
drop policy if exists attachments_write_insert on public.attachments;
create policy attachments_write_insert on public.attachments for insert to authenticated
  with check (public.is_staff() and public.in_company_write(company_id));
drop policy if exists attachments_write_update on public.attachments;
create policy attachments_write_update on public.attachments for update to authenticated
  using (public.is_staff() and public.in_company_write(company_id)) with check (public.is_staff() and public.in_company_write(company_id));
drop policy if exists attachments_delete on public.attachments;
create policy attachments_delete on public.attachments for delete to authenticated
  using (public.in_company_write(company_id) and (public.is_manager() or (public.is_staff() and created_by = auth.uid())));

-- 6) Historial de hallazgos: solo agregar -----------------------------------
drop policy if exists finding_events_write on public.finding_events;
drop policy if exists finding_events_insert on public.finding_events;
create policy finding_events_insert on public.finding_events for insert to authenticated
  with check (public.is_staff() and public.in_company_write(company_id));

-- 7) Flujo de hallazgos (misma función de 28 + 2 reglas al final) -----------
create or replace function public.enforce_finding_workflow()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare uid uuid := auth.uid();
begin
  if uid is null then return new; end if;

  if new.status is distinct from old.status then
    if not ((old.status, new.status) in (
         ('abierto','en_accion'), ('en_analisis','en_accion'), ('abierto','en_analisis'),
         ('en_accion','verificacion'), ('verificacion','cerrado'), ('verificacion','abierto'),
         ('abierto','descripcion'), ('descripcion','contencion'), ('contencion','rca'), ('rca','en_accion'),
         ('registro','detalles'), ('detalles','solicitud'), ('solicitud','d1'),
         ('solicitud','solicitud_rechazada'), ('solicitud_rechazada','registro'), ('solicitud_rechazada','solicitud'),
         ('d1','d2'), ('d2','d3'), ('d3','d4'),
         ('d4','d5'), ('d5','d6'), ('d6','d8'), ('d8','verificacion'),
         ('d8','d8_revision'), ('d8_revision','d8'), ('d8_revision','verificacion'),
         ('d4','d4_revision'), ('d4_revision','d4'), ('d4_revision','verificacion'),
         ('verificacion','cerrado'), ('verificacion','registro'))) then
      raise exception 'Cambio de etapa no permitido (% → %)', old.status, new.status;
    end if;
    if old.status = 'verificacion' and not public.is_admin() then
      raise exception 'Solo un administrador puede aceptar o rechazar la verificación';
    end if;
    if old.status in ('registro','detalles','solicitud_rechazada') and not public.is_admin() then
      raise exception 'Solo un administrador puede avanzar esta etapa';
    end if;
    if old.status in ('d4_revision','d8_revision') and not (old.reviewer_id = uid or public.is_admin()) then
      raise exception 'Solo el revisor asignado o un administrador puede resolver la revisión';
    end if;
    if old.status in ('abierto','en_analisis','en_accion','descripcion','contencion','rca','solicitud','d1','d2','d3','d4','d5','d6','d8')
       and not (old.owner_id = uid or public.is_admin()) then
      raise exception 'Solo el responsable asignado o un administrador puede avanzar este hallazgo';
    end if;
  end if;

  if new.reviewer_id is distinct from old.reviewer_id and not (old.owner_id = uid or public.is_admin()) then
    raise exception 'Solo el responsable asignado o un administrador puede elegir al revisor';
  end if;
  -- v33: nadie revisa su propio reporte
  if new.reviewer_id is distinct from old.reviewer_id and new.reviewer_id is not null and new.reviewer_id = new.owner_id then
    raise exception 'El responsable no puede ser revisor de su propio reporte';
  end if;

  -- v33: el contador de traslado no se puede reiniciar (solo un administrador)
  if new.transfer_count < old.transfer_count and not public.is_admin() then
    raise exception 'No se puede reiniciar el traslado del hallazgo';
  end if;
  if new.transfer_count > old.transfer_count then
    if old.transfer_count >= 1 then raise exception 'Este hallazgo ya fue trasladado una vez'; end if;
    -- Regla de producción: cualquier staff (admin/manager/supervisor/auditor) puede trasladar, no solo el responsable actual.
    if not (old.owner_id = uid or public.is_staff()) then
      raise exception 'Solo el responsable asignado o personal de calidad puede trasladar el hallazgo';
    end if;
  elsif new.owner_id is distinct from old.owner_id and not public.is_admin() then
    raise exception 'Solo un administrador puede reasignar el responsable';
  end if;

  return new;
end $function$;

-- 8) Diagnóstico de Quality Control (solo lectura) ---------------------------
do $$
declare r record;
begin
  for r in select tablename, policyname, cmd, roles::text roles, coalesce(qual, with_check) expr from pg_policies
            where schemaname = 'public' and tablename like 'inspection%' order by tablename, policyname loop
    raise notice '8) %.% (% %): %', r.tablename, r.policyname, r.cmd, r.roles, r.expr;
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;
