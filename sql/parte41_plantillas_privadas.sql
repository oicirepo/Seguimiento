-- =====================================================================
-- PARTE 41 — Plantillas de exportación guardadas en la base (no públicas)   (Neon > SQL Editor > Run)
-- Requiere las partes 2 y 3. No cambia contraseñas. Se puede correr más de una vez.
-- Después de correrlo: Neon > Data API > "Refresh schema cache".
--
-- Las planillas (Excel, y más adelante Word) que usa la web para exportar ya no están en el repositorio
-- público: se guardan acá y solo las puede bajar una cuenta habilitada, después de iniciar sesión.
-- Las sube el administrador: desde la web (Ajustes > Administración > Plantillas de exportación)
-- o corriendo el archivo «cargar_plantillas.sql» que se entrega aparte (no va al repositorio).
-- =====================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.plantillas (
  nombre      text PRIMARY KEY,
  contenido   bytea NOT NULL,
  actualizada timestamptz NOT NULL DEFAULT now(),
  subida_por  text
);
ALTER TABLE public.plantillas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.plantillas FROM PUBLIC;
DO $do$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anonymous') THEN EXECUTE 'REVOKE ALL ON public.plantillas FROM anonymous'; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN EXECUTE 'REVOKE ALL ON public.plantillas FROM authenticated'; END IF;
END $do$;

-- Bajar una plantilla (en base64): cualquier cuenta habilitada
CREATE OR REPLACE FUNCTION public.plantilla(p_nombre text)
RETURNS TABLE (contenido text, actualizada timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF public.rol_web() IS NULL THEN
    RAISE EXCEPTION 'Tu cuenta todavía no está habilitada';
  END IF;
  RETURN QUERY SELECT encode(p.contenido, 'base64'), p.actualizada FROM public.plantillas p WHERE p.nombre = p_nombre;
END $fn$;

-- Lista (sin el contenido), para la pantalla del administrador
CREATE OR REPLACE FUNCTION public.admin_plantillas()
RETURNS TABLE (nombre text, bytes integer, actualizada timestamptz, subida_por text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NOT public.es_admin() THEN RAISE EXCEPTION 'Solo un administrador puede ver las plantillas'; END IF;
  RETURN QUERY SELECT p.nombre, length(p.contenido), p.actualizada, p.subida_por FROM public.plantillas p ORDER BY p.nombre;
END $fn$;

-- Subir o reemplazar una plantilla: solo administrador
CREATE OR REPLACE FUNCTION public.admin_guardar_plantilla(p_nombre text, p_contenido text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_bytes bytea;
BEGIN
  IF NOT public.es_admin() THEN RAISE EXCEPTION 'Solo un administrador puede subir plantillas'; END IF;
  IF p_nombre !~ '^[a-z0-9][a-z0-9._-]{1,80}\.(xlsx|docx)$' THEN
    RAISE EXCEPTION 'Nombre de plantilla no válido (letras minúsculas, números, guiones; .xlsx o .docx)';
  END IF;
  v_bytes := decode(p_contenido, 'base64');
  IF length(v_bytes) > 5 * 1024 * 1024 THEN RAISE EXCEPTION 'La plantilla pasa de 5 MB'; END IF;
  IF substring(v_bytes FROM 1 FOR 2) <> '\x504b'::bytea THEN RAISE EXCEPTION 'El archivo no es un .xlsx ni un .docx'; END IF;
  INSERT INTO public.plantillas (nombre, contenido, actualizada, subida_por)
  VALUES (p_nombre, v_bytes, now(), (SELECT nombre FROM public.usuarios_web WHERE user_id = auth.user_id()))
  ON CONFLICT (nombre) DO UPDATE SET contenido = EXCLUDED.contenido, actualizada = now(), subida_por = EXCLUDED.subida_por;
END $fn$;

REVOKE ALL ON FUNCTION public.plantilla(text), public.admin_plantillas(), public.admin_guardar_plantilla(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.plantilla(text), public.admin_plantillas(), public.admin_guardar_plantilla(text, text) TO authenticated;

COMMIT;
