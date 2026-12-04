-- Copia de los tiempos diarios del reporte oficial 4 "Eventos resumidos".
-- No se deriva de GPS ni de geocercas; se conserva la procedencia.
create table if not exists public.zonar_eventos_oficiales (
  empresa_id uuid not null,
  dia date not null,
  placa text not null,
  stop_segundos integer not null check (stop_segundos >= 0),
  idle_segundos integer not null check (idle_segundos >= 0),
  drive_segundos integer not null check (drive_segundos >= 0),
  total_segundos integer not null check (total_segundos > 0),
  sincronizado_en timestamptz not null default now(),
  primary key (empresa_id, dia, placa),
  constraint zonar_eventos_oficiales_suma check
    (stop_segundos + idle_segundos + drive_segundos = total_segundos)
);
alter table public.zonar_eventos_oficiales enable row level security;
drop policy if exists zonar_eventos_oficiales_lectura on public.zonar_eventos_oficiales;
create policy zonar_eventos_oficiales_lectura on public.zonar_eventos_oficiales
  for select to authenticated using (public.onboarding_es_miembro(empresa_id));
drop policy if exists zonar_eventos_oficiales_insertar on public.zonar_eventos_oficiales;
create policy zonar_eventos_oficiales_insertar on public.zonar_eventos_oficiales
  for insert to authenticated with check (public.agrotrack_puede_editar_geocercas(empresa_id));
drop policy if exists zonar_eventos_oficiales_actualizar on public.zonar_eventos_oficiales;
create policy zonar_eventos_oficiales_actualizar on public.zonar_eventos_oficiales
  for update to authenticated using (public.agrotrack_puede_editar_geocercas(empresa_id))
  with check (public.agrotrack_puede_editar_geocercas(empresa_id));
revoke all on public.zonar_eventos_oficiales from anon, public;
grant select, insert, update on public.zonar_eventos_oficiales to authenticated;
