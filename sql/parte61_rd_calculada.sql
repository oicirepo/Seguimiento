-- Parte 61: fecha de recepción definitiva calculada para las estructuras con RD que no la tienen:
-- fecha de fin de obra + 2 años. Se guarda en el hito «Recepción definitiva» (fecha real y estado HECHO),
-- con una nota que dice que es calculada. Las que no tienen fecha de fin quedan sin fecha.
-- No pisa ninguna fecha ya cargada. Se puede correr más de una vez.
BEGIN;
WITH destino AS (
  SELECT DISTINCT ON (e.id) h.id AS hito, (e.fecha_fin + interval '2 years')::date AS fecha
  FROM public.v_estructuras e
  JOIN public.hitos h ON h.estructura_id = e.id AND h.nombre = 'Recepción definitiva'
  WHERE e.recepcion = 'RD' AND e.fecha_fin IS NOT NULL
  ORDER BY e.id, h.id
)
UPDATE public.hitos h
   SET fecha_real = d.fecha, estado = 'HECHO', modificado = now(),
       notas = concat_ws(E'\n', nullif(h.notas, ''), 'Fecha calculada: fin de obra + 2 años.')
  FROM destino d
 WHERE h.id = d.hito AND h.fecha_real IS NULL;

-- resumen: estructuras con RD, cuántas tienen fecha y cuántas no (las que quedan no tienen fecha de fin)
SELECT count(*) FILTER (WHERE fecha_rd IS NOT NULL) AS con_fecha, count(*) FILTER (WHERE fecha_rd IS NULL) AS sin_fecha
FROM (SELECT e.id, (SELECT h.fecha_real FROM public.hitos h WHERE h.estructura_id = e.id AND h.nombre = 'Recepción definitiva' ORDER BY h.id LIMIT 1) AS fecha_rd
      FROM public.v_estructuras e WHERE e.recepcion = 'RD') x;
COMMIT;
