-- =====================================================================
-- PARTE 26 — Perfiles de modelos de estructura (para las mediciones)   (Neon > SQL Editor > Run)
-- Requiere la parte 25. No cambia datos existentes ni contraseñas. Se puede correr más de una vez.
-- Después de correrlo: Neon > Data API > "Refresh schema cache".
--
-- Un perfil es un modelo (marca y altura): qué planilla usa (monopolo o mástil) y sus datos
-- (tramos, niveles, riendas, tolerancias). Se crean y se cambian desde la web, sin tocar código.
-- Los perfiles de los modelos reales no están en el repositorio público: se cargan desde la web
-- (Ajustes > Perfiles de modelos) o con el archivo aparte «perfiles_datos.sql».
-- =====================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.perfiles_medicion (
  id          uuid PRIMARY KEY,
  nombre      text NOT NULL,
  tipo        text NOT NULL CHECK (tipo IN ('monopolo', 'mastil')),
  datos       jsonb NOT NULL DEFAULT '{}'::jsonb,
  autor       text,
  creado      timestamptz NOT NULL DEFAULT now(),
  modificado  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.perfiles_medicion ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.perfiles_lista()
RETURNS SETOF public.perfiles_medicion
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF public.rol_web() IS NULL THEN
    RAISE EXCEPTION 'Tu usuario no está habilitado';
  END IF;
  RETURN QUERY SELECT * FROM public.perfiles_medicion ORDER BY tipo, nombre;
END $fn$;

CREATE OR REPLACE FUNCTION public.guardar_perfil(p_id uuid, p_nombre text, p_tipo text, p_datos jsonb)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_nombre text;
BEGIN
  IF coalesce(public.rol_web(), '') <> 'EDITOR' THEN
    RAISE EXCEPTION 'Solo un usuario con permiso de editor puede cambiar perfiles';
  END IF;
  IF nullif(trim(p_nombre), '') IS NULL THEN
    RAISE EXCEPTION 'El perfil necesita un nombre';
  END IF;
  SELECT nombre INTO v_nombre FROM public.usuarios_web WHERE user_id = auth.user_id();
  UPDATE public.perfiles_medicion
     SET nombre = trim(p_nombre), tipo = p_tipo, datos = coalesce(p_datos, '{}'::jsonb), autor = v_nombre, modificado = now()
   WHERE id = p_id;
  IF NOT FOUND THEN
    INSERT INTO public.perfiles_medicion (id, nombre, tipo, datos, autor)
    VALUES (p_id, trim(p_nombre), p_tipo, coalesce(p_datos, '{}'::jsonb), v_nombre);
  END IF;
  RETURN p_id;
END $fn$;

CREATE OR REPLACE FUNCTION public.borrar_perfil(p_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NOT public.es_admin() THEN
    RAISE EXCEPTION 'Solo el administrador puede borrar perfiles';
  END IF;
  DELETE FROM public.perfiles_medicion WHERE id = p_id;
END $fn$;

REVOKE ALL ON FUNCTION public.perfiles_lista(), public.guardar_perfil(uuid, text, text, jsonb), public.borrar_perfil(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.perfiles_lista(), public.guardar_perfil(uuid, text, text, jsonb), public.borrar_perfil(uuid) TO authenticated;

COMMIT;
