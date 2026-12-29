-- NAX · Cuarteles (segmentos) de Pomalca
-- Unidad mínima de análisis: División > Campo > Cuartel (segmento).
-- Geometría en GeoJSON WGS84 (lon/lat) en la columna `geometria`.
-- Lectura: miembros de la empresa. Escritura: ingeniero/administrador.
-- Replica el patrón de RLS de agrotrack_geocercas.

CREATE TABLE IF NOT EXISTS public.nax_cuarteles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  source_key TEXT NOT NULL CHECK (btrim(source_key) <> ''), -- OBJECTID original, único por empresa
  enlace TEXT,            -- ID del cuartel "codigo-nsegmento" (p. ej. 211-15)
  codigo TEXT,            -- código del campo
  n_segmento INTEGER,     -- número de segmento dentro del campo
  division TEXT,          -- Pomalca 1 | Pomalca 2 | Saltur_Sipan | Pampagrande
  anexo TEXT,             -- zona
  campo TEXT,             -- nombre del campo
  variedad TEXT,          -- variedad de caña
  estado TEXT,            -- Producción, Mancha Cultivable, etc.
  area_ha NUMERIC,        -- hectáreas netas
  n_corte INTEGER,        -- número de corte
  f_siembra DATE,         -- fecha de siembra
  f_corte DATE,           -- fecha de corte/siembra de referencia
  dist_fabrica NUMERIC,   -- distancia a fábrica (km)
  geometria JSONB NOT NULL CHECK (jsonb_typeof(geometria) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_nax_cuarteles_empresa_source
  ON public.nax_cuarteles (empresa_id, source_key);

CREATE INDEX IF NOT EXISTS idx_nax_cuarteles_empresa_division
  ON public.nax_cuarteles (empresa_id, division);

CREATE INDEX IF NOT EXISTS idx_nax_cuarteles_empresa_campo
  ON public.nax_cuarteles (empresa_id, campo);

-- Permiso de escritura (ingeniero/administrador), igual que geocercas.
CREATE OR REPLACE FUNCTION public.nax_puede_editar_cuarteles(p_empresa_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.empresa_miembros AS miembro
    WHERE miembro.empresa_id = p_empresa_id
      AND miembro.user_id = auth.uid()::TEXT
      AND miembro.activo IS TRUE
      AND miembro.rol IN ('administrador', 'ingeniero')
  );
$$;

REVOKE ALL ON FUNCTION public.nax_puede_editar_cuarteles(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nax_puede_editar_cuarteles(UUID) TO authenticated;

ALTER TABLE public.nax_cuarteles ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE existing_policy RECORD;
BEGIN
  FOR existing_policy IN
    SELECT policyname FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'nax_cuarteles'
  LOOP
    EXECUTE format('DROP POLICY %I ON public.nax_cuarteles', existing_policy.policyname);
  END LOOP;
END;
$$;

CREATE POLICY nax_cuarteles_select_member
  ON public.nax_cuarteles
  FOR SELECT TO authenticated
  USING (public.onboarding_es_miembro(empresa_id));

CREATE POLICY nax_cuarteles_insert_engineer
  ON public.nax_cuarteles
  FOR INSERT TO authenticated
  WITH CHECK (public.nax_puede_editar_cuarteles(empresa_id));

CREATE POLICY nax_cuarteles_update_engineer
  ON public.nax_cuarteles
  FOR UPDATE TO authenticated
  USING (public.nax_puede_editar_cuarteles(empresa_id))
  WITH CHECK (public.nax_puede_editar_cuarteles(empresa_id));

CREATE POLICY nax_cuarteles_delete_admin
  ON public.nax_cuarteles
  FOR DELETE TO authenticated
  USING (public.onboarding_es_admin(empresa_id));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.nax_cuarteles TO authenticated;

-- Divisiones distintas por empresa (para poblar el filtro sin traer geometrías).
CREATE OR REPLACE FUNCTION public.nax_cuarteles_divisiones(p_empresa_id UUID)
RETURNS TABLE (division TEXT, n BIGINT, area_ha NUMERIC)
LANGUAGE SQL
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
  SELECT c.division, COUNT(*) AS n, COALESCE(SUM(c.area_ha), 0) AS area_ha
  FROM public.nax_cuarteles AS c
  WHERE c.empresa_id = p_empresa_id
  GROUP BY c.division
  ORDER BY c.division;
$$;

REVOKE ALL ON FUNCTION public.nax_cuarteles_divisiones(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nax_cuarteles_divisiones(UUID) TO authenticated;
