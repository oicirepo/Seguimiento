-- Parte 54: un solo perfil por mástil, con dos variantes de verticalidad.
-- Antes cada mástil tenía dos perfiles: «riendas y antirrotor» y «completo» (con todos los empalmes).
-- Ahora el perfil guarda los dos juegos de niveles: «niveles» (riendas y antirrotor) y «niveles_completa»
-- (con empalmes). Riendas, tolerancia, anclajes y cargas previstas son los mismos para las dos.
-- Para cada perfil «completo» se busca su par (mismo fabricante, altura y licitaciones):
--   sus niveles pasan al par como «niveles_completa», las mediciones que lo usaban pasan al par y se borra.
-- Un «completo» sin par queda como perfil único (sus niveles sirven para las dos variantes hasta que se corrijan).
-- No cambia la estructura de la base. Se puede correr más de una vez.
BEGIN;
CREATE TEMP TABLE pares ON COMMIT DROP AS
SELECT c.id AS completo, b.id AS basico, b.nombre AS nombre_basico
FROM public.perfiles_medicion c
JOIN LATERAL (
  SELECT b.id, b.nombre FROM public.perfiles_medicion b
  WHERE b.tipo = 'mastil' AND b.id <> c.id AND coalesce(b.datos->>'version', 'basica') <> 'completa'
    AND coalesce(b.datos->>'fabricante', '') = coalesce(c.datos->>'fabricante', '')
    AND coalesce(b.datos->>'altura_m', '') = coalesce(c.datos->>'altura_m', '')
    AND coalesce(b.datos->>'licitaciones', '') = coalesce(c.datos->>'licitaciones', '')
  ORDER BY b.nombre LIMIT 1) b ON true
WHERE c.tipo = 'mastil' AND c.datos->>'version' = 'completa';

-- 1) el par recibe los niveles completos (si todavía no tenía)
UPDATE public.perfiles_medicion b
   SET datos = (b.datos - 'version') || jsonb_build_object('niveles_completa', c.datos->'niveles'), modificado = now()
  FROM pares p JOIN public.perfiles_medicion c ON c.id = p.completo
 WHERE b.id = p.basico AND NOT (b.datos ? 'niveles_completa' AND jsonb_array_length(b.datos->'niveles_completa') > 0);

-- 2) las mediciones que usaban el «completo» pasan al perfil unido (siguen siendo de la variante completa)
UPDATE public.mediciones m
   SET datos = m.datos || jsonb_build_object('perfil_id', p.basico, 'perfil_nombre', p.nombre_basico, 'version', 'completa')
  FROM pares p
 WHERE m.datos->>'perfil_id' = p.completo::text;

-- 3) se borran los «completo» que ya se unieron
DELETE FROM public.perfiles_medicion c USING pares p WHERE c.id = p.completo;

-- 4) un «completo» sin par: queda como único perfil, con sus niveles en las dos variantes
UPDATE public.perfiles_medicion
   SET datos = (datos - 'version') || jsonb_build_object('niveles_completa', datos->'niveles'), modificado = now()
 WHERE tipo = 'mastil' AND datos->>'version' = 'completa';

-- 5) a los demás perfiles de mástil se les saca la marca de versión
UPDATE public.perfiles_medicion SET datos = datos - 'version' WHERE tipo = 'mastil' AND datos ? 'version';

SELECT nombre, jsonb_array_length(coalesce(datos->'niveles', '[]')) AS niveles_riendas_antirrotor,
       jsonb_array_length(coalesce(datos->'niveles_completa', '[]')) AS niveles_con_empalmes
  FROM public.perfiles_medicion WHERE tipo = 'mastil' ORDER BY nombre;
COMMIT;
