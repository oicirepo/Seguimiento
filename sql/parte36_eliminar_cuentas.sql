-- =====================================================================
-- PARTE 36 — Eliminar cuentas (pedidos de acceso que no van, o usuarios que ya no corresponden)
-- (Neon > SQL Editor > Run). Requiere la parte 31. No cambia contraseñas de la base. Se puede correr más de una vez.
-- Después de correrlo: Neon > Data API > "Refresh schema cache".
--
-- El administrador elimina una cuenta desde Usuarios:
--   - se le quita el acceso (si tenía) y
--   - se borra la cuenta de inicio de sesión (Neon Auth), así ya no puede entrar y el correo queda libre.
--   Si Neon no deja borrarla desde la base, la cuenta queda descartada: no aparece más en «Esperando
--   habilitación» y no tiene acceso (se puede borrar a mano en Neon > Auth > Users).
-- Lo que esa persona cargó (cuaderno, mediciones, historial) no se borra.
-- =====================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.cuentas_descartadas (
  user_id    text PRIMARY KEY,
  email      text,
  descartada timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.cuentas_descartadas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cuentas_descartadas FROM PUBLIC;
DO $do$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anonymous') THEN EXECUTE 'REVOKE ALL ON public.cuentas_descartadas FROM anonymous'; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN EXECUTE 'REVOKE ALL ON public.cuentas_descartadas FROM authenticated'; END IF;
END $do$;

CREATE OR REPLACE FUNCTION public.admin_eliminar_cuenta(p_user_id text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_email text;
BEGIN
  IF NOT public.es_admin() THEN
    RAISE EXCEPTION 'Solo un administrador puede eliminar cuentas';
  END IF;
  IF p_user_id = auth.user_id() THEN
    RAISE EXCEPTION 'No podés eliminar tu propia cuenta';
  END IF;
  IF EXISTS (SELECT 1 FROM public.usuarios_web WHERE user_id = p_user_id AND admin) THEN
    RAISE EXCEPTION 'Es administrador: primero sacale el permiso de administrador';
  END IF;
  SELECT to_jsonb(u)->>'email' INTO v_email FROM neon_auth."user" u WHERE to_jsonb(u)->>'id' = p_user_id;

  DELETE FROM public.usuarios_web WHERE user_id = p_user_id;
  BEGIN
    DELETE FROM neon_auth."user" u WHERE to_jsonb(u)->>'id' = p_user_id;
    IF FOUND THEN
      DELETE FROM public.cuentas_descartadas WHERE user_id = p_user_id;
      RETURN 'BORRADA';
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL;   -- sin permiso sobre neon_auth o con datos que dependen: se descarta
  END;
  INSERT INTO public.cuentas_descartadas (user_id, email) VALUES (p_user_id, v_email)
  ON CONFLICT (user_id) DO NOTHING;
  RETURN 'DESCARTADA';
END $fn$;

-- La lista de Usuarios ya no muestra las cuentas descartadas que no tienen acceso
DROP FUNCTION IF EXISTS public.admin_usuarios();
CREATE FUNCTION public.admin_usuarios()
RETURNS TABLE (user_id text, email text, nombre_cuenta text, registrado text,
               nombre text, rol text, iniciales_do text, admin boolean, habilitado boolean, con_obras boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
#variable_conflict use_column
BEGIN
  IF NOT public.es_admin() THEN
    RAISE EXCEPTION 'Solo un administrador puede ver los usuarios';
  END IF;
  RETURN QUERY
  SELECT x.j->>'id', x.j->>'email', x.j->>'name',
         coalesce(x.j->>'createdAt', x.j->>'created_at'),
         w.nombre, w.rol, w.iniciales_do, coalesce(w.admin, false), (w.user_id IS NOT NULL), coalesce(w.con_obras, false)
  FROM (SELECT to_jsonb(u) AS j FROM neon_auth."user" u) x
  LEFT JOIN public.usuarios_web w ON w.user_id = x.j->>'id'
  WHERE w.user_id IS NOT NULL
     OR (public.correo_permitido(x.j->>'email')
         AND NOT EXISTS (SELECT 1 FROM public.cuentas_descartadas d WHERE d.user_id = x.j->>'id'))
  ORDER BY (w.user_id IS NOT NULL), coalesce(x.j->>'createdAt', x.j->>'created_at') DESC NULLS LAST;
END $fn$;

-- Si un administrador vuelve a habilitar una cuenta descartada, deja de estar descartada
CREATE OR REPLACE FUNCTION public.cuenta_ya_no_descartada() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  DELETE FROM public.cuentas_descartadas WHERE user_id = NEW.user_id;
  RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS cuenta_ya_no_descartada ON public.usuarios_web;
CREATE TRIGGER cuenta_ya_no_descartada AFTER INSERT ON public.usuarios_web
  FOR EACH ROW EXECUTE FUNCTION public.cuenta_ya_no_descartada();

REVOKE ALL ON FUNCTION public.admin_eliminar_cuenta(text), public.admin_usuarios(), public.cuenta_ya_no_descartada() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_eliminar_cuenta(text), public.admin_usuarios() TO authenticated;

COMMIT;
