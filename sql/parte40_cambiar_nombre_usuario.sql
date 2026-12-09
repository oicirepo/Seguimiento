-- =====================================================================
-- PARTE 40 — Cambiar el nombre de usuario   (Neon > SQL Editor > Run)
-- Requiere las partes 3, 19 y 25. No cambia contraseñas. Se puede correr más de una vez.
-- Después de correrlo: Neon > Data API > "Refresh schema cache".
--
-- * Cada usuario cambia su propio nombre desde Ajustes > Mi cuenta (cambiar_mi_nombre).
-- * El administrador cambia el de cualquiera desde Usuarios (como ya hacía admin_habilitar).
-- * Al cambiar un nombre, lo ya firmado con el nombre anterior pasa al nuevo: cuaderno, mediciones,
--   perfiles, historial y pedidos de borrado. En el cuaderno y los perfiles (que guardan solo el nombre)
--   se cambia lo firmado con el nombre anterior siempre que ningún otro usuario use ese nombre.
-- * Dos usuarios no pueden tener el mismo nombre (sin importar mayúsculas), para que la firma no se confunda.
-- =====================================================================
BEGIN;

-- 1. El historial no anota las firmas que se actualizan por un cambio de nombre
CREATE OR REPLACE FUNCTION public.anotar_historial() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_uid    text;
  v_antes  jsonb;
  v_desp   jsonb;
  v_fila   jsonb;
  v_ga     geometry;
  v_gd     geometry;
  v_geom   boolean;
  v_tipo   text;
  v_codigo text;
  v_det    text;
  v_ptipo  text;
  v_pid    bigint;
  v_nombre text;
BEGIN
  -- cambios de nombre de usuario (parte 40): no se anotan uno por uno
  IF coalesce(current_setting('app.sin_historial', true), '') = '1' THEN
    RETURN NULL;
  END IF;
  BEGIN
    v_uid := nullif(trim(auth.user_id()), '');
  EXCEPTION WHEN others THEN
    v_uid := NULL;
  END;
  IF v_uid IS NULL THEN
    RETURN NULL;
  END IF;
  v_geom := TG_TABLE_NAME NOT IN ('hitos', 'cuaderno');
  IF TG_OP <> 'INSERT' THEN
    v_antes := to_jsonb(OLD) - 'geom';
    IF v_geom THEN v_ga := OLD.geom; END IF;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    v_desp := to_jsonb(NEW) - 'geom';
    IF v_geom THEN v_gd := NEW.geom; END IF;
  END IF;
  IF TG_OP = 'UPDATE' AND (v_antes - 'modificado') = (v_desp - 'modificado')
     AND v_ga::text IS NOT DISTINCT FROM v_gd::text THEN
    RETURN NULL;
  END IF;
  v_fila := coalesce(v_desp, v_antes);
  v_tipo := CASE TG_TABLE_NAME WHEN 'Estructuras OICI Obra' THEN 'estructura' WHEN 'Obras' THEN 'obra'
                               WHEN 'Relevamiento' THEN 'relevamiento' WHEN 'Amojonamiento' THEN 'amojonamiento'
                               WHEN 'Triangulos' THEN 'triangulo' WHEN 'Padrones' THEN 'padron'
                               WHEN 'hitos' THEN 'hito' WHEN 'cuaderno' THEN 'cuaderno' ELSE TG_TABLE_NAME END;
  IF v_tipo IN ('hito', 'cuaderno') THEN
    IF v_fila->>'estructura_id' IS NOT NULL THEN
      v_ptipo := 'estructura';
      v_pid := (v_fila->>'estructura_id')::bigint;
      SELECT to_jsonb(e)->>'CÓDIGO' INTO v_codigo FROM public."Estructuras OICI Obra" e WHERE e.fid = v_pid;
    ELSE
      v_ptipo := 'obra';
      v_pid := (v_fila->>'obra_id')::bigint;
      SELECT to_jsonb(o)->>'CÓDIGO' INTO v_codigo FROM public."Obras" o WHERE o.fid = v_pid;
    END IF;
    v_det := CASE WHEN v_tipo = 'hito' THEN v_fila->>'nombre' ELSE left(v_fila->>'texto', 80) END;
  ELSE
    v_codigo := coalesce(v_fila->>'CÓDIGO', CASE WHEN v_fila ? 'PADRON' THEN 'Padrón ' || coalesce(v_fila->>'PADRON', 'sin número') END);
  END IF;
  SELECT nombre INTO v_nombre FROM public.usuarios_web WHERE user_id = v_uid;
  INSERT INTO public.historial (tx, usuario_id, usuario_nombre, tabla, tipo, objeto_id, codigo, detalle, padre_tipo, padre_id,
                                op, antes, despues, geom_antes, geom_despues, deshace_tx)
  VALUES (txid_current(), v_uid, v_nombre, TG_TABLE_NAME, v_tipo, coalesce((v_fila->>'fid')::bigint, (v_fila->>'id')::bigint),
          v_codigo, v_det, v_ptipo, v_pid, TG_OP, v_antes, v_desp, v_ga, v_gd,
          nullif(current_setting('app.deshacer', true), '')::bigint);
  RETURN NULL;
END $fn$;

-- 2. Cuando cambia el nombre en usuarios_web, se actualiza lo firmado
CREATE OR REPLACE FUNCTION public.nombre_usuario_cambiado() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_solo boolean;
BEGIN
  NEW.nombre := trim(NEW.nombre);
  IF NEW.nombre IS NOT DISTINCT FROM OLD.nombre THEN RETURN NEW; END IF;
  IF length(coalesce(NEW.nombre, '')) < 2 OR length(NEW.nombre) > 60 THEN
    RAISE EXCEPTION 'El nombre tiene que tener entre 2 y 60 letras';
  END IF;
  IF EXISTS (SELECT 1 FROM public.usuarios_web w WHERE w.user_id <> NEW.user_id AND lower(trim(w.nombre)) = lower(NEW.nombre)) THEN
    RAISE EXCEPTION 'Ya hay otro usuario con el nombre «%»', NEW.nombre;
  END IF;
  v_solo := NOT EXISTS (SELECT 1 FROM public.usuarios_web w WHERE w.user_id <> NEW.user_id AND w.nombre = OLD.nombre);

  PERFORM set_config('app.sin_historial', '1', true);
  IF v_solo AND OLD.nombre IS NOT NULL THEN
    UPDATE public.cuaderno SET autor = NEW.nombre WHERE autor = OLD.nombre;
    IF to_regclass('public.perfiles_medicion') IS NOT NULL THEN
      UPDATE public.perfiles_medicion SET autor = NEW.nombre WHERE autor = OLD.nombre;
    END IF;
  END IF;
  IF to_regclass('public.mediciones') IS NOT NULL THEN
    UPDATE public.mediciones SET autor = NEW.nombre WHERE autor_id = NEW.user_id;
  END IF;
  IF to_regclass('public.historial') IS NOT NULL THEN
    UPDATE public.historial SET usuario_nombre = NEW.nombre WHERE usuario_id = NEW.user_id;
  END IF;
  IF to_regclass('public.solicitudes_borrado') IS NOT NULL THEN
    UPDATE public.solicitudes_borrado SET pedido_nombre = NEW.nombre WHERE pedido_por = NEW.user_id;
  END IF;
  PERFORM set_config('app.sin_historial', '', true);
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.nombre_usuario_cambiado() FROM PUBLIC;
DROP TRIGGER IF EXISTS nombre_usuario_cambiado ON public.usuarios_web;
CREATE TRIGGER nombre_usuario_cambiado BEFORE UPDATE OF nombre ON public.usuarios_web
  FOR EACH ROW EXECUTE FUNCTION public.nombre_usuario_cambiado();

-- 3. Cada usuario cambia su propio nombre
CREATE OR REPLACE FUNCTION public.cambiar_mi_nombre(p_nombre text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_nombre text;
BEGIN
  IF public.rol_web() IS NULL THEN
    RAISE EXCEPTION 'Tu cuenta todavía no está habilitada';
  END IF;
  UPDATE public.usuarios_web SET nombre = p_nombre WHERE user_id = auth.user_id()
  RETURNING nombre INTO v_nombre;
  RETURN v_nombre;
END $fn$;
REVOKE ALL ON FUNCTION public.cambiar_mi_nombre(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cambiar_mi_nombre(text) TO authenticated;

COMMIT;
