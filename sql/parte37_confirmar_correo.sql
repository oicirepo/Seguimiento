-- =====================================================================
-- PARTE 37 — Confirmar el correo con un código al crear la cuenta
-- (Neon > SQL Editor > Run). Requiere las partes 31 y 36. No cambia contraseñas de la base. Se puede correr más de una vez.
-- Después de correrlo: Neon > Data API > "Refresh schema cache".
--
-- Lo que hace:
--   1. Marca como confirmados los correos de las cuentas que ya tienen acceso, para que no se les
--      pida el código la próxima vez que entren.
--   2. La lista de Usuarios muestra si cada pedido nuevo ya confirmó su correo.
--
-- Para activar la confirmación (en Neon, no en SQL):
--   Settings > Better Auth > Email & password: "Sign-up with Email" y "Verify at Sign-up" activados,
--   Verification method: "Verification code".
-- =====================================================================
BEGIN;

-- 1. Cuentas que ya tienen acceso: correo confirmado
DO $do$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'neon_auth' AND table_name = 'user' AND column_name = 'emailVerified') THEN
    BEGIN
      UPDATE neon_auth."user" u SET "emailVerified" = true
      WHERE NOT coalesce(u."emailVerified", false)
        AND EXISTS (SELECT 1 FROM public.usuarios_web w WHERE w.user_id = u.id::text);
      RAISE NOTICE 'Correos confirmados: %', (SELECT count(*) FROM neon_auth."user" WHERE "emailVerified");
    EXCEPTION WHEN insufficient_privilege THEN
      RAISE NOTICE 'Neon no deja marcar los correos desde acá: a esas cuentas se les va a pedir el código una vez, al entrar.';
    END;
  ELSE
    RAISE NOTICE 'No se encontró la columna emailVerified: a las cuentas existentes se les va a pedir el código una vez, al entrar.';
  END IF;
END $do$;

-- 2. admin_usuarios con correo_confirmado
DROP FUNCTION IF EXISTS public.admin_usuarios();
CREATE FUNCTION public.admin_usuarios()
RETURNS TABLE (user_id text, email text, nombre_cuenta text, registrado text,
               nombre text, rol text, iniciales_do text, admin boolean, habilitado boolean, con_obras boolean,
               correo_confirmado boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
#variable_conflict use_column
BEGIN
  IF NOT public.es_admin() THEN
    RAISE EXCEPTION 'Solo un administrador puede ver los usuarios';
  END IF;
  RETURN QUERY
  SELECT x.j->>'id', x.j->>'email', x.j->>'name',
         coalesce(x.j->>'createdAt', x.j->>'created_at'),
         w.nombre, w.rol, w.iniciales_do, coalesce(w.admin, false), (w.user_id IS NOT NULL), coalesce(w.con_obras, false),
         (coalesce(x.j->>'emailVerified', x.j->>'email_verified'))::boolean
  FROM (SELECT to_jsonb(u) AS j FROM neon_auth."user" u) x
  LEFT JOIN public.usuarios_web w ON w.user_id = x.j->>'id'
  WHERE w.user_id IS NOT NULL
     OR (public.correo_permitido(x.j->>'email')
         AND NOT EXISTS (SELECT 1 FROM public.cuentas_descartadas d WHERE d.user_id = x.j->>'id'))
  ORDER BY (w.user_id IS NOT NULL), coalesce(x.j->>'createdAt', x.j->>'created_at') DESC NULLS LAST;
END $fn$;
REVOKE ALL ON FUNCTION public.admin_usuarios() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_usuarios() TO authenticated;

COMMIT;
