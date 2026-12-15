-- =====================================================================
-- 32 · Kiosko: solicitud de un NÚMERO DE PARTE NUEVO (sin formato todavía)
-- ---------------------------------------------------------------------
-- El Kiosko ahora permite "+ Nuevo número de parte": la solicitud llega
-- con format_id vacío y new_part = true. En el portal, al Atender, Calidad
-- confirma los datos de la parte, se crea el formato y se liga la solicitud.
--
-- Seguro para producción:
--   · Solo AGREGA una columna (con valor por omisión) y una política.
--   · Si format_id era obligatorio, deja de serlo (las solicitudes que ya
--     existen no cambian).
--   · Se puede correr más de una vez.
-- =====================================================================
begin;

-- 1) Marca de "número de parte nuevo"
alter table public.inspection_requests add column if not exists new_part boolean not null default false;

-- 2) format_id puede venir vacío (solo en solicitudes de número de parte nuevo)
do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'inspection_requests'
                and column_name = 'format_id' and is_nullable = 'NO') then
    alter table public.inspection_requests alter column format_id drop not null;
    raise notice 'inspection_requests.format_id ahora acepta vacío';
  end if;
end $$;

-- 3) El Kiosko (rol anon) puede registrar una solicitud de número de parte nuevo.
--    Política adicional (permisiva): se suma a la que ya usa el Kiosko, no la reemplaza.
drop policy if exists inspection_requests_kiosk_new_part on public.inspection_requests;
create policy inspection_requests_kiosk_new_part on public.inspection_requests
  for insert to anon
  with check (
    new_part
    and format_id is null
    and coalesce(status, 'pendiente') = 'pendiente'
    and company_id is not null
    and length(trim(coalesce(part_number, ''))) between 1 and 60
  );

-- 4) Diagnóstico: políticas y triggers de la tabla (por si alguno exige formato)
do $$
declare r record;
begin
  for r in select policyname, cmd, roles::text as roles, coalesce(with_check, qual) as expr
             from pg_policies where schemaname = 'public' and tablename = 'inspection_requests' loop
    raise notice 'política % (% %): %', r.policyname, r.cmd, r.roles, r.expr;
  end loop;
  for r in select tgname from pg_trigger
            where tgrelid = 'public.inspection_requests'::regclass and not tgisinternal loop
    raise notice 'trigger: %', r.tgname;
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;
