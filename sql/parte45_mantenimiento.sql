-- parte45: Mantenimiento de obras OICI
-- - Cada usuario es de un sector (obras o mantenimiento). Todos ven los dos; cada uno edita solo en el suyo.
--   El jefe y el administrador editan en los dos.
-- - rol_web() pasa a ser el rol en Seguimiento de obras: un editor de mantenimiento ahí es lector.
--   rol_mant() es el rol en Mantenimiento.
-- - Mediciones con origen (obra / mantenimiento): cada una la edita quien puede en ese sector.
-- - mantenimiento_estructuras(): estructuras con RD, fecha de RD, última medición y próxima inspección (cada 3 años; parte46 la reemplaza).
-- Se puede correr más de una vez.

-- 1) Sector y jefe
ALTER TABLE public.usuarios_web ADD COLUMN IF NOT EXISTS sector text NOT NULL DEFAULT 'obras';
ALTER TABLE public.usuarios_web ADD COLUMN IF NOT EXISTS jefe boolean NOT NULL DEFAULT false;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'usuarios_web_sector_check') THEN
    ALTER TABLE public.usuarios_web ADD CONSTRAINT usuarios_web_sector_check CHECK (sector IN ('obras', 'mantenimiento'));
  END IF;
END $$;

-- 2) Roles efectivos
CREATE OR REPLACE FUNCTION public.rol_web() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE WHEN rol = 'EDITOR' AND NOT (sector = 'obras' OR jefe OR admin) THEN 'LECTOR' ELSE rol END
  FROM public.usuarios_web WHERE user_id = auth.user_id()
$$;

CREATE OR REPLACE FUNCTION public.rol_mant() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE WHEN rol = 'EDITOR' AND NOT (sector = 'mantenimiento' OR jefe OR admin) THEN 'LECTOR' ELSE rol END
  FROM public.usuarios_web WHERE user_id = auth.user_id()
$$;
REVOKE ALL ON FUNCTION public.rol_mant() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rol_mant() TO authenticated;

CREATE OR REPLACE FUNCTION public.es_jefe() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce((SELECT jefe OR admin FROM public.usuarios_web WHERE user_id = auth.user_id()), false)
$$;
REVOKE ALL ON FUNCTION public.es_jefe() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.es_jefe() TO authenticated;

-- 3) Mediciones con origen
ALTER TABLE public.mediciones ADD COLUMN IF NOT EXISTS origen text NOT NULL DEFAULT 'obra';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mediciones_origen_check') THEN
    ALTER TABLE public.mediciones ADD CONSTRAINT mediciones_origen_check CHECK (origen IN ('obra', 'mantenimiento'));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.puede_medir(p_origen text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE p_origen WHEN 'mantenimiento' THEN coalesce(public.rol_mant(), '') = 'EDITOR'
                       ELSE coalesce(public.rol_web(), '') = 'EDITOR' END
$$;
REVOKE ALL ON FUNCTION public.puede_medir(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.puede_medir(text) TO authenticated;

DROP FUNCTION IF EXISTS public.guardar_medicion(uuid, integer, text, date, jsonb, jsonb);
CREATE OR REPLACE FUNCTION public.guardar_medicion(p_id uuid, p_estructura integer, p_tipo text, p_fecha date,
  p_datos jsonb, p_resultado jsonb, p_origen text DEFAULT 'obra')
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_nombre text;
  v_origen text;
BEGIN
  -- una medición que ya existe conserva su origen
  SELECT origen INTO v_origen FROM public.mediciones WHERE id = p_id;
  v_origen := coalesce(v_origen, nullif(p_origen, ''), 'obra');
  IF v_origen NOT IN ('obra', 'mantenimiento') THEN
    RAISE EXCEPTION 'Origen no válido: %', v_origen;
  END IF;
  IF NOT public.puede_medir(v_origen) THEN
    RAISE EXCEPTION 'No tenés permiso para guardar mediciones de %', CASE v_origen WHEN 'mantenimiento' THEN 'mantenimiento' ELSE 'obra' END;
  END IF;
  IF v_origen = 'mantenimiento' AND NOT EXISTS (
       SELECT 1 FROM public."Estructuras OICI Obra" WHERE fid = p_estructura AND "RECEPCIÓN" = 'RD') THEN
    RAISE EXCEPTION 'Las mediciones de mantenimiento son para estructuras con recepción definitiva';
  END IF;
  SELECT nombre INTO v_nombre FROM public.usuarios_web WHERE user_id = auth.user_id();
  UPDATE public.mediciones
     SET tipo = p_tipo, fecha = coalesce(p_fecha, current_date), datos = coalesce(p_datos, '{}'::jsonb),
         resultado = p_resultado, modificado = now()
   WHERE id = p_id AND estructura_id = p_estructura;
  IF NOT FOUND THEN
    INSERT INTO public.mediciones (id, estructura_id, tipo, fecha, datos, resultado, autor, autor_id, origen)
    VALUES (p_id, p_estructura, p_tipo, coalesce(p_fecha, current_date), coalesce(p_datos, '{}'::jsonb), p_resultado,
            v_nombre, auth.user_id(), v_origen);
  END IF;
  RETURN p_id;
END $$;
REVOKE ALL ON FUNCTION public.guardar_medicion(uuid, integer, text, date, jsonb, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.guardar_medicion(uuid, integer, text, date, jsonb, jsonb, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.borrar_medicion(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT (public.es_jefe() OR EXISTS (SELECT 1 FROM public.mediciones
                                       WHERE id = p_id AND autor_id = auth.user_id() AND public.puede_medir(origen))) THEN
    RAISE EXCEPTION 'Solo quien la cargó, el jefe o el administrador pueden borrar una medición';
  END IF;
  DELETE FROM public.mediciones WHERE id = p_id;
END $$;

-- los perfiles de modelos los usan las mediciones de los dos sectores
CREATE OR REPLACE FUNCTION public.guardar_perfil(p_id uuid, p_nombre text, p_tipo text, p_datos jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_nombre text;
BEGIN
  IF NOT (public.puede_medir('obra') OR public.puede_medir('mantenimiento')) THEN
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
END $$;

-- 4) Estructuras en mantenimiento (las que tienen recepción definitiva)
CREATE OR REPLACE FUNCTION public.mantenimiento_estructuras()
RETURNS TABLE(id integer, codigo text, nombre text, estructura text, licitacion text, anio text, director_obra text,
              candado text, lat double precision, lon double precision, fecha_fin date, fecha_rd date,
              mediciones_obra integer, mediciones_mant integer, ultima_medicion date, proxima_medicion date)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
#variable_conflict use_column
BEGIN
  IF public.rol_web() IS NULL THEN
    RAISE EXCEPTION 'Tu usuario no está habilitado';
  END IF;
  RETURN QUERY
  SELECT e.id::integer, e.codigo::text, e.nombre::text, e.estructura::text, e.licitacion::text, e.anio::text,
         e.director_obra::text, e.candado::text, e.lat::double precision, e.lon::double precision,
         e.fecha_fin::date, rd.fecha_real,
         coalesce(m.obra, 0)::integer, coalesce(m.mant, 0)::integer, m.ultima,
         (greatest(rd.fecha_real, m.ultima_mant) + interval '3 years')::date
  FROM public.v_estructuras e
  LEFT JOIN LATERAL (SELECT h.fecha_real FROM public.hitos h
                     WHERE h.estructura_id = e.id AND h.nombre = 'Recepción definitiva' ORDER BY h.id LIMIT 1) rd ON true
  LEFT JOIN LATERAL (SELECT count(*) FILTER (WHERE x.origen = 'obra') AS obra,
                            count(*) FILTER (WHERE x.origen = 'mantenimiento') AS mant,
                            max(x.fecha) AS ultima,
                            max(x.fecha) FILTER (WHERE x.origen = 'mantenimiento') AS ultima_mant
                     FROM public.mediciones x WHERE x.estructura_id = e.id) m ON true
  WHERE e.recepcion = 'RD'
  ORDER BY e.codigo;
END $$;
REVOKE ALL ON FUNCTION public.mantenimiento_estructuras() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mantenimiento_estructuras() TO authenticated;

-- Fecha de la recepción definitiva: la pueden cargar los editores de mantenimiento (o de obra)
CREATE OR REPLACE FUNCTION public.mant_fecha_rd(p_estructura integer, p_fecha date) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT (public.puede_medir('mantenimiento') OR public.puede_medir('obra')) THEN
    RAISE EXCEPTION 'No tenés permiso para cambiar la fecha de recepción definitiva';
  END IF;
  UPDATE public.hitos SET fecha_real = p_fecha, estado = CASE WHEN p_fecha IS NULL THEN estado ELSE 'HECHO' END, modificado = now()
   WHERE id = (SELECT h.id FROM public.hitos h WHERE h.estructura_id = p_estructura AND h.nombre = 'Recepción definitiva' ORDER BY h.id LIMIT 1);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Esa estructura no tiene el hito de recepción definitiva';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.mant_fecha_rd(integer, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mant_fecha_rd(integer, date) TO authenticated;

-- 5) Administración de usuarios: sector y jefe
DROP FUNCTION IF EXISTS public.admin_usuarios();
CREATE FUNCTION public.admin_usuarios()
RETURNS TABLE(user_id text, email text, nombre_cuenta text, registrado text, nombre text, rol text, iniciales_do text,
              admin boolean, habilitado boolean, con_obras boolean, correo_confirmado boolean, sector text, jefe boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.es_admin() THEN
    RAISE EXCEPTION 'Solo un administrador puede ver los usuarios';
  END IF;
  RETURN QUERY
  SELECT x.j->>'id', x.j->>'email', x.j->>'name',
         coalesce(x.j->>'createdAt', x.j->>'created_at'),
         w.nombre, w.rol, w.iniciales_do, coalesce(w.admin, false), (w.user_id IS NOT NULL), coalesce(w.con_obras, false),
         (coalesce(x.j->>'emailVerified', x.j->>'email_verified'))::boolean,
         coalesce(w.sector, 'obras'), coalesce(w.jefe, false)
  FROM (SELECT to_jsonb(u) AS j FROM neon_auth."user" u) x
  LEFT JOIN public.usuarios_web w ON w.user_id = x.j->>'id'
  WHERE w.user_id IS NOT NULL
     OR (public.correo_permitido(x.j->>'email')
         AND NOT EXISTS (SELECT 1 FROM public.cuentas_descartadas d WHERE d.user_id = x.j->>'id'))
  ORDER BY (w.user_id IS NOT NULL), coalesce(x.j->>'createdAt', x.j->>'created_at') DESC NULLS LAST;
END $$;
REVOKE ALL ON FUNCTION public.admin_usuarios() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_usuarios() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_sector(p_user_id text, p_sector text, p_jefe boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.es_admin() THEN
    RAISE EXCEPTION 'Solo un administrador puede cambiar el sector';
  END IF;
  IF p_sector NOT IN ('obras', 'mantenimiento') THEN
    RAISE EXCEPTION 'Sector no válido: %', p_sector;
  END IF;
  UPDATE public.usuarios_web SET sector = p_sector, jefe = coalesce(p_jefe, false) WHERE user_id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Primero hay que habilitar la cuenta';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.admin_sector(text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_sector(text, text, boolean) TO authenticated;
