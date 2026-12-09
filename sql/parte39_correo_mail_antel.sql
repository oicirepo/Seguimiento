-- =====================================================================
-- PARTE 39 — Cuentas también con correo @mail.antel.com.uy   (Neon > SQL Editor > Run)
-- Requiere la parte 31. No cambia contraseñas. Se puede correr más de una vez.
-- Después de correrlo: Neon > Data API > "Refresh schema cache".
--
-- Correos permitidos para crear cuentas: @antel.com.uy y @mail.antel.com.uy.
-- Siguen necesitando la aprobación del administrador, como siempre.
-- Para sumar otro dominio más adelante, se agrega en la expresión de abajo y en CORREO_ANTEL (api.js).
-- =====================================================================
CREATE OR REPLACE FUNCTION public.correo_permitido(p_email text) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $fn$
  SELECT coalesce(lower(trim(p_email)) ~ '^[^@\s]+@(mail\.)?antel\.com\.uy$', false)
$fn$;
REVOKE ALL ON FUNCTION public.correo_permitido(text) FROM PUBLIC;

-- prueba (tiene que dar t, t, f, f)
SELECT public.correo_permitido('a@antel.com.uy') AS antel,
       public.correo_permitido('a@mail.antel.com.uy') AS mail_antel,
       public.correo_permitido('a@gmail.com') AS otro,
       public.correo_permitido('a@xmail.antel.com.uy') AS parecido;
