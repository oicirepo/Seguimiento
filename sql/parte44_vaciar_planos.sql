-- =====================================================================
-- PARTE 44 — Vaciar el campo Planos de estructuras y obras   (Neon > SQL Editor > Run)
-- Requiere las partes 9, 19 y 40. No cambia contraseñas. Se puede correr más de una vez.
--
-- Deja vacío "PLANOS" (Estructuras OICI Obra) y "Planos" (Obras), y borra esos enlaces también del
-- historial de cambios y de las copias de respaldo de lo borrado, para que no queden en ningún lado.
-- Los cambios hechos solo en Planos desaparecen del historial. No toca ningún otro campo.
-- =====================================================================
BEGIN;

-- cuántos había (se ve en el resultado de abajo)
CREATE TEMP TABLE planos_antes ON COMMIT DROP AS
SELECT (SELECT count(*) FROM public."Estructuras OICI Obra" WHERE coalesce("PLANOS", '') <> '') AS estructuras,
       (SELECT count(*) FROM public."Obras" WHERE coalesce("Planos", '') <> '') AS obras;

-- el vaciado no se anota uno por uno en el historial
SELECT set_config('app.sin_historial', '1', true);

UPDATE public."Estructuras OICI Obra" SET "PLANOS" = NULL WHERE "PLANOS" IS NOT NULL;
UPDATE public."Obras" SET "Planos" = NULL WHERE "Planos" IS NOT NULL;

-- historial: se quita Planos de los valores de antes y después
UPDATE public.historial
   SET antes = antes - 'PLANOS' - 'Planos', despues = despues - 'PLANOS' - 'Planos'
 WHERE tabla IN ('Estructuras OICI Obra', 'Obras')
   AND (antes ?| ARRAY['PLANOS', 'Planos'] OR despues ?| ARRAY['PLANOS', 'Planos']);
-- y se borran los cambios que eran solo de Planos (quedaron sin diferencia)
DELETE FROM public.historial
 WHERE tabla IN ('Estructuras OICI Obra', 'Obras') AND op = 'UPDATE'
   AND (antes - 'modificado') IS NOT DISTINCT FROM (despues - 'modificado')
   AND geom_antes IS NOT DISTINCT FROM geom_despues;

-- copias de respaldo de lo borrado
UPDATE public.solicitudes_borrado
   SET respaldo = respaldo #- '{fila,PLANOS}' #- '{fila,Planos}'
 WHERE respaldo -> 'fila' ?| ARRAY['PLANOS', 'Planos'];

SELECT set_config('app.sin_historial', '', true);

SELECT a.estructuras AS estructuras_vaciadas, a.obras AS obras_vaciadas,
       (SELECT count(*) FROM public.historial WHERE tabla IN ('Estructuras OICI Obra', 'Obras')
          AND (antes ?| ARRAY['PLANOS', 'Planos'] OR despues ?| ARRAY['PLANOS', 'Planos'])) AS quedan_en_historial
FROM planos_antes a;

COMMIT;
