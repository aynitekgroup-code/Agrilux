-- ---------------------------------------------------------------------------
-- Agrilux Sentinel AI — Migración V2 (08/12/2026)
-- REQUIERE: 202612050001_sentinel.sql aplicada antes (tablas base).
-- No contiene credenciales. Aplicar en el SQL Editor de Supabase tras revisar.
--
-- Qué agrega:
--   1. Dispositivos: fundo, cultivo, GPS, intervalo configurable, activo.
--   2. Mediciones: humedad/temperatura foliar, GPS por lectura, origen
--      (dispositivo | simulador) para marcar datos simulados sin ambigüedad.
--   3. Alertas: riesgo, nivel (bajo/moderado/alto/crítico), explicación,
--      acción recomendada, validación humana y falsa alarma.
--   4. Tablas nuevas: sentinel_reglas (versionadas y aprobables),
--      sentinel_destinatarios (WhatsApp con consentimiento),
--      sentinel_mensajes (historial de envíos) y sentinel_conversacion
--      (asistente por WhatsApp).
--   5. La evaluación de riesgos sale del trigger SQL: ahora la hace el motor
--      compartido supabase/functions/sentinel-whatsapp/riesgos.js desde el
--      cron (scripts/cron-sentinel.sql) o bajo demanda desde la página.
--      Un solo motor = una sola explicación en toda la plataforma.
-- ---------------------------------------------------------------------------

-- 1) Dispositivos -------------------------------------------------------------
alter table public.sentinel_dispositivos
  add column if not exists fundo text,
  add column if not exists cultivo text not null default 'Palta Hass',
  add column if not exists gps_lat double precision
    check (gps_lat is null or gps_lat between -90 and 90),
  add column if not exists gps_lon double precision
    check (gps_lon is null or gps_lon between -180 and 180),
  add column if not exists intervalo_min integer not null default 15
    check (intervalo_min between 1 and 1440),
  add column if not exists activo boolean not null default true;

-- 2) Mediciones ---------------------------------------------------------------
alter table public.sentinel_mediciones
  add column if not exists temperatura_foliar double precision
    check (temperatura_foliar is null or temperatura_foliar between -40 and 85),
  add column if not exists humedad_foliar double precision
    check (humedad_foliar is null or humedad_foliar between 0 and 100),
  add column if not exists gps_lat double precision
    check (gps_lat is null or gps_lat between -90 and 90),
  add column if not exists gps_lon double precision
    check (gps_lon is null or gps_lon between -180 and 180),
  add column if not exists origen text not null default 'dispositivo'
    check (origen in ('dispositivo', 'simulador'));

create index if not exists sentinel_mediciones_empresa_fecha
  on public.sentinel_mediciones (empresa_id, fecha desc);

-- 3) Alertas ------------------------------------------------------------------
alter table public.sentinel_alertas
  add column if not exists riesgo text,
  add column if not exists nivel text
    check (nivel is null or nivel in ('bajo', 'moderado', 'alto', 'critico')),
  add column if not exists explicacion jsonb not null default '{}'::jsonb,
  add column if not exists accion text,
  add column if not exists validacion text not null default 'pendiente'
    check (validacion in ('pendiente', 'confirmada', 'descartada')),
  add column if not exists validada_por text,
  add column if not exists validada_en timestamptz,
  add column if not exists falsa_alarma boolean not null default false;

-- La validación/descarte es una operación de miembros autorizados.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'sentinel_alertas'
      and policyname = 'sentinel_alertas_update'
  ) then
    create policy sentinel_alertas_update on public.sentinel_alertas
      for update to authenticated
      using (public.sentinel_acceso(empresa_id))
      with check (public.sentinel_acceso(empresa_id));
  end if;
end $$;

-- 4) Reglas agronómicas versionadas -------------------------------------------
create table if not exists public.sentinel_reglas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id),
  clave text not null check (length(clave) between 1 and 60),
  nombre text not null check (length(nombre) between 1 and 120),
  parametros jsonb not null default '{}'::jsonb,
  recomendacion text not null default '',
  version integer not null default 1 check (version > 0),
  estado text not null default 'borrador'
    check (estado in ('borrador', 'aprobada', 'rechazada')),
  creada_por text,
  aprobada_por text,
  aprobada_en timestamptz,
  created_at timestamptz not null default now(),
  unique (empresa_id, clave, version)
);
create index if not exists sentinel_reglas_empresa
  on public.sentinel_reglas (empresa_id, clave, version desc);

-- 5) Destinatarios WhatsApp con consentimiento --------------------------------
create table if not exists public.sentinel_destinatarios (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id),
  nombre text not null check (length(nombre) between 1 and 120),
  telefono text not null check (telefono ~ '^\+?[0-9]{8,15}$'),
  fundo text,
  sector text,
  canal text not null default 'whatsapp' check (canal in ('whatsapp')),
  consentimiento boolean not null default false,
  consentimiento_en timestamptz,
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  unique (empresa_id, telefono)
);

-- 6) Historial de mensajes ----------------------------------------------------
create table if not exists public.sentinel_mensajes (
  id bigint generated always as identity primary key,
  empresa_id uuid not null references public.empresas(id),
  destinatario text not null,
  tipo text not null
    check (tipo in ('alerta', 'reporte_diario', 'reporte_semanal', 'asistente', 'sistema')),
  clave_duplicado text,
  asunto text,
  cuerpo text not null,
  estado text not null default 'pendiente'
    check (estado in ('pendiente', 'enviado', 'error', 'simulado')),
  intentos integer not null default 0 check (intentos >= 0),
  ultimo_error text,
  enviado_en timestamptz,
  alerta_id bigint references public.sentinel_alertas(id),
  created_at timestamptz not null default now()
);
-- Anti-duplicados: la misma clave solo se registra una vez por empresa.
create unique index if not exists sentinel_mensajes_duplicado
  on public.sentinel_mensajes (empresa_id, clave_duplicado)
  where clave_duplicado is not null;
create index if not exists sentinel_mensajes_empresa_fecha
  on public.sentinel_mensajes (empresa_id, created_at desc);

-- 7) Conversación con el asistente --------------------------------------------
create table if not exists public.sentinel_conversacion (
  id bigint generated always as identity primary key,
  empresa_id uuid not null references public.empresas(id),
  telefono text not null,
  direccion text not null check (direccion in ('entrada', 'salida')),
  texto text not null,
  intencion text,
  created_at timestamptz not null default now()
);
create index if not exists sentinel_conversacion_empresa_fecha
  on public.sentinel_conversacion (empresa_id, created_at desc);

-- 8) Retirar el trigger de alertas (evalúa el motor compartido) ---------------
drop trigger if exists sentinel_alertar_medicion on public.sentinel_mediciones;
drop function if exists public.sentinel_alertar_medicion();

-- 9) Roles: quién configura reglas y destinatarios -----------------------------
create or replace function public.sentinel_puede_configurar(p_empresa uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select public.onboarding_es_miembro(p_empresa)
    and exists (
      select 1 from public.empresa_miembros m
      where m.empresa_id = p_empresa
        and m.user_id::text = auth.uid()::text
        and m.activo is true
        and m.rol in ('administrador', 'ingeniero')
    );
$$;
revoke all on function public.sentinel_puede_configurar(uuid) from public, anon;
grant execute on function public.sentinel_puede_configurar(uuid) to authenticated;

-- 10) RLS ----------------------------------------------------------------------
alter table public.sentinel_reglas enable row level security;
alter table public.sentinel_destinatarios enable row level security;
alter table public.sentinel_mensajes enable row level security;
alter table public.sentinel_conversacion enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public'
    and tablename='sentinel_reglas' and policyname='sentinel_reglas_select') then
    create policy sentinel_reglas_select on public.sentinel_reglas
      for select to authenticated using (public.sentinel_acceso(empresa_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname='public'
    and tablename='sentinel_reglas' and policyname='sentinel_reglas_write') then
    create policy sentinel_reglas_write on public.sentinel_reglas
      for insert to authenticated with check (
        public.sentinel_acceso(empresa_id) and public.sentinel_puede_configurar(empresa_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname='public'
    and tablename='sentinel_reglas' and policyname='sentinel_reglas_update') then
    create policy sentinel_reglas_update on public.sentinel_reglas
      for update to authenticated
      using (public.sentinel_acceso(empresa_id) and public.sentinel_puede_configurar(empresa_id))
      with check (public.sentinel_acceso(empresa_id) and public.sentinel_puede_configurar(empresa_id));
  end if;

  if not exists (select 1 from pg_policies where schemaname='public'
    and tablename='sentinel_destinatarios' and policyname='sentinel_destinatarios_select') then
    create policy sentinel_destinatarios_select on public.sentinel_destinatarios
      for select to authenticated using (public.sentinel_acceso(empresa_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname='public'
    and tablename='sentinel_destinatarios' and policyname='sentinel_destinatarios_write') then
    create policy sentinel_destinatarios_write on public.sentinel_destinatarios
      for insert to authenticated with check (
        public.sentinel_acceso(empresa_id) and public.sentinel_puede_configurar(empresa_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname='public'
    and tablename='sentinel_destinatarios' and policyname='sentinel_destinatarios_update') then
    create policy sentinel_destinatarios_update on public.sentinel_destinatarios
      for update to authenticated
      using (public.sentinel_acceso(empresa_id) and public.sentinel_puede_configurar(empresa_id))
      with check (public.sentinel_acceso(empresa_id) and public.sentinel_puede_configurar(empresa_id));
  end if;

  if not exists (select 1 from pg_policies where schemaname='public'
    and tablename='sentinel_mensajes' and policyname='sentinel_mensajes_select') then
    create policy sentinel_mensajes_select on public.sentinel_mensajes
      for select to authenticated using (public.sentinel_acceso(empresa_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname='public'
    and tablename='sentinel_conversacion' and policyname='sentinel_conversacion_select') then
    create policy sentinel_conversacion_select on public.sentinel_conversacion
      for select to authenticated using (public.sentinel_acceso(empresa_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname='public'
    and tablename='sentinel_conversacion' and policyname='sentinel_conversacion_insert') then
    create policy sentinel_conversacion_insert on public.sentinel_conversacion
      for insert to authenticated with check (public.sentinel_acceso(empresa_id));
  end if;
end $$;

revoke all on public.sentinel_reglas, public.sentinel_destinatarios,
  public.sentinel_mensajes, public.sentinel_conversacion from public, anon;
grant select on public.sentinel_reglas, public.sentinel_destinatarios,
  public.sentinel_mensajes, public.sentinel_conversacion to authenticated;
grant insert, update on public.sentinel_reglas, public.sentinel_destinatarios
  to authenticated;
grant insert on public.sentinel_conversacion to authenticated;
grant select, insert, update on public.sentinel_reglas, public.sentinel_destinatarios,
  public.sentinel_mensajes, public.sentinel_conversacion to service_role;
grant usage, select on sequence public.sentinel_mensajes_id_seq,
  public.sentinel_conversacion_id_seq to authenticated, service_role;

-- 11) La Edge Function sentinel-ingest escribe mediciones con service_role -----
grant insert on public.sentinel_mediciones to service_role;

-- 12) Empresa de un número de WhatsApp (la usa el asistente conversacional) ----
-- Solo números autorizados con consentimiento resuelven una empresa; cualquier
-- otro número obtiene NULL y el asistente no responde con datos.
create or replace function public.sentinel_empresa_de_telefono(p_telefono text)
returns uuid language sql stable security definer set search_path = public, pg_temp as $$
  select d.empresa_id from public.sentinel_destinatarios d
  where d.telefono = p_telefono
    and d.consentimiento is true
    and d.activo is true
  limit 1;
$$;
revoke all on function public.sentinel_empresa_de_telefono(text) from public, anon, authenticated;
grant execute on function public.sentinel_empresa_de_telefono(text) to service_role;
