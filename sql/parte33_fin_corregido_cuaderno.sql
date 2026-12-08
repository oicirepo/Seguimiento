-- =====================================================================
-- PARTE 33 — «Fin corregido» en las estructuras y editar/borrar entradas del cuaderno
-- (Neon > SQL Editor > Run). No cambia datos existentes ni contraseñas. Se puede correr más de una vez.
-- Después de correrlo: Neon > Data API > "Refresh schema cache".
--
-- - Agrega la columna "FIN CORREGIDO" (fecha) a "Estructuras OICI Obra". En QGIS / QField aparece como
--   un campo más (recargá la capa). "FIN PREVISTO" queda igual: en la web se muestra como «Fin previsto pliego».
-- - Un usuario Editor puede cambiar o borrar entradas del cuaderno de obra (queda en el historial y se puede deshacer).
-- Requiere la parte 23 (candado).
-- =====================================================================
BEGIN;

ALTER TABLE public."Estructuras OICI Obra" ADD COLUMN IF NOT EXISTS "FIN CORREGIDO" date;

DO $do$
DECLARE
  v_def text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'v_estructuras' AND column_name = 'fin_corregido') THEN
    v_def := rtrim(pg_get_viewdef('public.v_estructuras'::regclass, true), E'; \n');
    EXECUTE format('CREATE OR REPLACE VIEW public.v_estructuras WITH (security_invoker = true) AS
                    SELECT v.*, x."FIN CORREGIDO" AS fin_corregido
                    FROM (%s) v LEFT JOIN public."Estructuras OICI Obra" x ON x.fid = v.id', v_def);
  END IF;
END $do$;

CREATE OR REPLACE FUNCTION public.editar_capa(p_tipo text, p_id integer, p_cambios jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_tabla     text;
  v_permitido text[];
  v_cols      text;
  v_n         integer;
BEGIN
  IF coalesce(public.rol_web(), '') <> 'EDITOR' THEN
    RAISE EXCEPTION 'Solo un usuario con permiso de editor puede cambiar datos';
  END IF;
  IF p_tipo = 'estructura' THEN
    v_tabla := 'Estructuras OICI Obra';
    v_permitido := ARRAY['ESTADO', 'ESTRUCTURA', 'LICITACIÓN', 'AÑO', 'D.O.', 'FECHA INICIO', 'FECHA FIN',
                         'RECEPCIÓN', 'PLANOS', 'OBSERVACIONES', 'FIN PREVISTO', 'FIN CORREGIDO', 'OI', 'ART', 'CANDADO'];
  ELSIF p_tipo = 'obra' THEN
    v_tabla := 'Obras';
    v_permitido := ARRAY['Estado', 'Sala', 'Localidad', 'Departamento', 'Licitación', 'Tarea', 'Descripción',
                         'D.O.', 'Planos', 'FIN PREVISTO', 'FECHA FIN', 'OI', 'ART', 'CANDADO'];
  ELSE
    RAISE EXCEPTION 'Capa desconocida: %', p_tipo;
  END IF;

  SELECT string_agg(quote_ident(k), ', ') INTO v_cols
  FROM jsonb_object_keys(coalesce(p_cambios, '{}'::jsonb)) AS k
  WHERE k = ANY (v_permitido)
    AND EXISTS (SELECT 1 FROM information_schema.columns c
                WHERE c.table_schema = 'public' AND c.table_name = v_tabla AND c.column_name = k);
  IF v_cols IS NULL THEN RAISE EXCEPTION 'No hay campos para cambiar'; END IF;

  EXECUTE format('UPDATE public.%I SET (%s) = (SELECT %s FROM jsonb_populate_record(NULL::public.%I, $1)) WHERE fid = $2',
                 v_tabla, v_cols, v_cols, v_tabla)
    USING p_cambios, p_id;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n = 0 THEN RAISE EXCEPTION 'No se encontró el elemento % en %', p_id, v_tabla; END IF;
END $fn$;

REVOKE ALL ON FUNCTION public.editar_capa(text, integer, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.editar_capa(text, integer, jsonb) TO authenticated;

-- Cuaderno: cambiar y borrar entradas (solo Editor)
GRANT UPDATE (fecha, tipo, texto), DELETE ON public.cuaderno TO authenticated;
DROP POLICY IF EXISTS web_editar ON public.cuaderno;
CREATE POLICY web_editar ON public.cuaderno FOR UPDATE TO authenticated
  USING (public.rol_web() = 'EDITOR') WITH CHECK (public.rol_web() = 'EDITOR');
DROP POLICY IF EXISTS web_borrar ON public.cuaderno;
CREATE POLICY web_borrar ON public.cuaderno FOR DELETE TO authenticated
  USING (public.rol_web() = 'EDITOR');

COMMIT;

SELECT column_name FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'v_estructuras' AND column_name IN ('fin_previsto', 'fin_corregido');
