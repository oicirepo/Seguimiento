-- =====================================================================
-- PARTE 43 — Colores de candado editables (Ajustes > Administración > Candados)   (Neon > SQL Editor > Run)
-- Requiere la parte 23. No cambia contraseñas. Se puede correr más de una vez.
-- Después de correrlo: Neon > Data API > "Refresh schema cache".
--
-- El listado de colores y de localidades deja de estar en el código público de la web:
--   candado_colores  — cada color (clave, nombre, color en la pantalla)
--   candado_lugares  — un departamento entero (sin ubicación) o una localidad (con lat/lon), y su color
-- Color automático de un punto: si su departamento tiene localidades con ubicación, el de la más cercana;
-- si no, el del departamento. El color elegido a mano en la ficha (columna CANDADO) sigue mandando.
-- Los datos iniciales se cargan con el archivo aparte «candados_datos.sql» (no va al repositorio).
-- =====================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.candado_colores (
  clave  text PRIMARY KEY,
  nombre text NOT NULL,
  color  text NOT NULL DEFAULT '#9e9e9e',
  orden  integer NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS public.candado_lugares (
  id           serial PRIMARY KEY,
  nombre       text NOT NULL,
  departamento text NOT NULL,
  color        text NOT NULL REFERENCES public.candado_colores(clave) ON UPDATE CASCADE,
  lat          double precision,
  lon          double precision
);
ALTER TABLE public.candado_colores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.candado_lugares ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.candado_colores, public.candado_lugares FROM PUBLIC;
DO $do$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anonymous') THEN
    EXECUTE 'REVOKE ALL ON public.candado_colores, public.candado_lugares FROM anonymous'; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL ON public.candado_colores, public.candado_lugares FROM authenticated'; END IF;
END $do$;

-- Todo el listado, para cualquier cuenta habilitada
CREATE OR REPLACE FUNCTION public.candados()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF public.rol_web() IS NULL THEN RAISE EXCEPTION 'Tu cuenta todavía no está habilitada'; END IF;
  RETURN jsonb_build_object(
    'colores', coalesce((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.orden, c.nombre) FROM public.candado_colores c), '[]'::jsonb),
    'lugares', coalesce((SELECT jsonb_agg(to_jsonb(l) ORDER BY l.departamento, l.lat IS NOT NULL, l.nombre) FROM public.candado_lugares l), '[]'::jsonb));
END $fn$;

-- Administrador: crear o cambiar un color
CREATE OR REPLACE FUNCTION public.admin_guardar_candado_color(p_clave text, p_nombre text, p_color text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE v_clave text;
BEGIN
  IF NOT public.es_admin() THEN RAISE EXCEPTION 'Solo un administrador puede cambiar los candados'; END IF;
  IF coalesce(trim(p_nombre), '') = '' THEN RAISE EXCEPTION 'Falta el nombre del color'; END IF;
  IF p_color !~ '^#[0-9a-fA-F]{6}$' THEN RAISE EXCEPTION 'El color tiene que ser como #1e63d6'; END IF;
  v_clave := coalesce(nullif(trim(p_clave), ''),
                      lower(regexp_replace(translate(trim(p_nombre), 'ÁÉÍÓÚÑáéíóúñ', 'AEIOUNaeioun'), '[^A-Za-z0-9]+', '_', 'g')));
  INSERT INTO public.candado_colores (clave, nombre, color, orden)
  VALUES (v_clave, trim(p_nombre), lower(p_color), (SELECT coalesce(max(orden), 0) + 1 FROM public.candado_colores))
  ON CONFLICT (clave) DO UPDATE SET nombre = EXCLUDED.nombre, color = EXCLUDED.color;
  RETURN v_clave;
END $fn$;

-- Administrador: borrar un color que no usa ningún lugar
CREATE OR REPLACE FUNCTION public.admin_borrar_candado_color(p_clave text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NOT public.es_admin() THEN RAISE EXCEPTION 'Solo un administrador puede cambiar los candados'; END IF;
  IF EXISTS (SELECT 1 FROM public.candado_lugares WHERE color = p_clave) THEN
    RAISE EXCEPTION 'Hay lugares con ese color: cambialos antes de borrarlo';
  END IF;
  DELETE FROM public.candado_colores WHERE clave = p_clave;
END $fn$;

-- Administrador: crear (p_id nulo) o cambiar un lugar
CREATE OR REPLACE FUNCTION public.admin_guardar_candado_lugar(p_id integer, p_nombre text, p_departamento text,
                                                              p_color text, p_lat double precision, p_lon double precision)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE v_id integer;
BEGIN
  IF NOT public.es_admin() THEN RAISE EXCEPTION 'Solo un administrador puede cambiar los candados'; END IF;
  IF coalesce(trim(p_nombre), '') = '' OR coalesce(trim(p_departamento), '') = '' THEN
    RAISE EXCEPTION 'Faltan el nombre o el departamento';
  END IF;
  IF (p_lat IS NULL) <> (p_lon IS NULL) OR (p_lat IS NOT NULL AND NOT (p_lat BETWEEN -36 AND -29 AND p_lon BETWEEN -59.5 AND -52)) THEN
    RAISE EXCEPTION 'La ubicación no está en Uruguay';
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO public.candado_lugares (nombre, departamento, color, lat, lon)
    VALUES (trim(p_nombre), upper(trim(p_departamento)), p_color, p_lat, p_lon) RETURNING id INTO v_id;
  ELSE
    UPDATE public.candado_lugares SET nombre = trim(p_nombre), departamento = upper(trim(p_departamento)),
           color = p_color, lat = p_lat, lon = p_lon
    WHERE id = p_id RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'No se encontró ese lugar'; END IF;
  END IF;
  RETURN v_id;
END $fn$;

CREATE OR REPLACE FUNCTION public.admin_borrar_candado_lugar(p_id integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NOT public.es_admin() THEN RAISE EXCEPTION 'Solo un administrador puede cambiar los candados'; END IF;
  DELETE FROM public.candado_lugares WHERE id = p_id;
END $fn$;

REVOKE ALL ON FUNCTION public.candados(), public.admin_guardar_candado_color(text, text, text),
  public.admin_borrar_candado_color(text), public.admin_guardar_candado_lugar(integer, text, text, text, double precision, double precision),
  public.admin_borrar_candado_lugar(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.candados(), public.admin_guardar_candado_color(text, text, text),
  public.admin_borrar_candado_color(text), public.admin_guardar_candado_lugar(integer, text, text, text, double precision, double precision),
  public.admin_borrar_candado_lugar(integer) TO authenticated;

COMMIT;
