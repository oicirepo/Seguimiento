-- =====================================================================
-- PARTE 42 — Nombre en Obras, planilla de solicitud de OI y Notificación   (Neon > SQL Editor > Run)
-- Requiere las partes 22, 34 y 41. No cambia datos existentes ni contraseñas. Se puede correr más de una vez.
-- Después de correrlo: Neon > Data API > "Refresh schema cache".
--
-- - "Obras": columna "NOMBRE" (texto), como en estructuras. En QGIS aparece como un campo más (recargá la capa).
-- - "Estructuras OICI Obra": columna "NOTIFICACIÓN" (fecha en que se copió por última vez la nota de pedido).
-- - Firma de la Notificación: el nombre es el del usuario que tiene asignado ese director de obra (Usuarios),
--   y el título sale de Ajustes > Administración > Firmas de directores de obra (G.S. Arq.; el resto Ing.).
-- - La plantilla de la solicitud de OI se sube en Ajustes > Plantillas de exportación con el nombre «solicitud-oi.xlsx».
-- =====================================================================
BEGIN;

ALTER TABLE public."Obras" ADD COLUMN IF NOT EXISTS "NOMBRE" text;
ALTER TABLE public."Estructuras OICI Obra" ADD COLUMN IF NOT EXISTS "NOTIFICACIÓN" date;

DO $do$
DECLARE
  v_def text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'v_obras' AND column_name = 'nombre') THEN
    v_def := rtrim(pg_get_viewdef('public.v_obras'::regclass, true), E'; \n');
    EXECUTE format('CREATE OR REPLACE VIEW public.v_obras WITH (security_invoker = true) AS
                    SELECT v.*, x."NOMBRE" AS nombre
                    FROM (%s) v LEFT JOIN public."Obras" x ON x.fid = v.id', v_def);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'v_estructuras' AND column_name = 'notificacion') THEN
    v_def := rtrim(pg_get_viewdef('public.v_estructuras'::regclass, true), E'; \n');
    EXECUTE format('CREATE OR REPLACE VIEW public.v_estructuras WITH (security_invoker = true) AS
                    SELECT v.*, x."NOTIFICACIÓN" AS notificacion
                    FROM (%s) v LEFT JOIN public."Estructuras OICI Obra" x ON x.fid = v.id', v_def);
  END IF;
END $do$;

-- Firmas de los directores de obra
CREATE TABLE IF NOT EXISTS public.firmas_do (
  iniciales text PRIMARY KEY,
  titulo    text NOT NULL DEFAULT 'Ing.'
);
ALTER TABLE public.firmas_do DROP COLUMN IF EXISTS nombre;
INSERT INTO public.firmas_do (iniciales, titulo) VALUES ('G.S.', 'Arq.') ON CONFLICT (iniciales) DO NOTHING;
ALTER TABLE public.firmas_do ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.firmas_do FROM PUBLIC;
DO $do$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anonymous') THEN EXECUTE 'REVOKE ALL ON public.firmas_do FROM anonymous'; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN EXECUTE 'REVOKE ALL ON public.firmas_do FROM authenticated'; END IF;
END $do$;

-- Firma de cada director de obra: título (tabla firmas_do; si no está, Ing.) y nombre del usuario con esas iniciales
DROP FUNCTION IF EXISTS public.firmas_do();
CREATE FUNCTION public.firmas_do()
RETURNS TABLE (iniciales text, titulo text, nombre text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF public.rol_web() IS NULL THEN RAISE EXCEPTION 'Tu cuenta todavía no está habilitada'; END IF;
  RETURN QUERY
  SELECT i.ini, coalesce(f.titulo, 'Ing.'),
         (SELECT w.nombre FROM public.usuarios_web w WHERE upper(trim(w.iniciales_do)) = i.ini
           ORDER BY w.admin DESC, w.nombre LIMIT 1)
  FROM (SELECT upper(trim(w.iniciales_do)) AS ini FROM public.usuarios_web w WHERE coalesce(trim(w.iniciales_do), '') <> ''
        UNION SELECT f2.iniciales FROM public.firmas_do f2) i
  LEFT JOIN public.firmas_do f ON f.iniciales = i.ini
  ORDER BY i.ini;
END $fn$;

-- Título de cada director de obra (Arq. o Ing.): solo administrador
DROP FUNCTION IF EXISTS public.admin_guardar_firma(text, text, text);
CREATE OR REPLACE FUNCTION public.admin_guardar_titulo(p_iniciales text, p_titulo text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NOT public.es_admin() THEN RAISE EXCEPTION 'Solo un administrador puede cambiar las firmas'; END IF;
  p_iniciales := upper(trim(p_iniciales));
  IF p_iniciales = '' THEN RAISE EXCEPTION 'Faltan las iniciales'; END IF;
  INSERT INTO public.firmas_do (iniciales, titulo) VALUES (p_iniciales, coalesce(nullif(trim(p_titulo), ''), 'Ing.'))
  ON CONFLICT (iniciales) DO UPDATE SET titulo = EXCLUDED.titulo;
END $fn$;

REVOKE ALL ON FUNCTION public.firmas_do(), public.admin_guardar_titulo(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.firmas_do(), public.admin_guardar_titulo(text, text) TO authenticated;

-- Guardar cambios: NOMBRE en obras y NOTIFICACIÓN en estructuras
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
                         'RECEPCIÓN', 'PLANOS', 'OBSERVACIONES', 'FIN PREVISTO', 'FIN CORREGIDO', 'NOMBRE', 'OI', 'ART',
                         'CANDADO', 'NOTIFICACIÓN'];
  ELSIF p_tipo = 'obra' THEN
    v_tabla := 'Obras';
    v_permitido := ARRAY['Estado', 'Sala', 'Localidad', 'Departamento', 'Licitación', 'Tarea', 'Descripción',
                         'D.O.', 'Planos', 'FIN PREVISTO', 'FECHA FIN', 'OI', 'ART', 'CANDADO', 'NOMBRE'];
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

COMMIT;
