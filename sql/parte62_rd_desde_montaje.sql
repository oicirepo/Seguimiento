-- Parte 62: excepción para las estructuras con RD sin fecha de fin de obra (y sin fecha de RD).
-- Se toma la fecha de montaje del ART (columna F. Instalacion) como fin de obra y la RD queda en montaje + 2 años.
-- Solo para esta lista; las demás siguen la regla de siempre (parte 61: fin de obra + 2 años).
-- En 11D y RB6 el ART tiene el año mal escrito (0023): se tomó 2023.
-- No pisa ninguna fecha ya cargada. Se puede correr más de una vez.
BEGIN;
WITH montaje(codigo, fecha) AS (VALUES
  ('11D', DATE '2023-11-25'),
  ('AE2', DATE '2024-04-08'),
  ('AZK', DATE '2023-07-07'),
  ('CD2', DATE '2022-08-06'),
  ('EPA', DATE '2023-11-25'),
  ('ETP', DATE '2024-01-22'),
  ('LEL', DATE '2023-05-10'),
  ('LUJ', DATE '2023-06-10'),
  ('NTV', DATE '2024-01-25'),
  ('PCQ', DATE '2023-08-20'),
  ('PZV', DATE '2023-12-19'),
  ('R6C', DATE '2023-12-04'),
  ('RB6', DATE '2023-12-16'),
  ('RI4', DATE '2023-12-15'),
  ('SBA', DATE '2022-10-26'),
  ('SCN', DATE '2022-10-19'),
  ('SCP', DATE '2024-03-15'),
  ('SL2', DATE '2023-04-01'),
  ('SRG', DATE '2024-02-23'),
  ('TOF', DATE '2023-08-10'),
  ('TOU', DATE '2023-08-17'),
  ('TOV', DATE '2023-08-28'),
  ('VNU', DATE '2023-11-17')
), destino AS (
  SELECT DISTINCT ON (e.id) h.id AS hito, (m.fecha + interval '2 years')::date AS fecha
  FROM montaje m
  JOIN public.v_estructuras e ON upper(trim(e.codigo)) = m.codigo AND e.recepcion = 'RD'
  JOIN public.hitos h ON h.estructura_id = e.id AND h.nombre = 'Recepción definitiva'
  ORDER BY e.id, h.id
)
UPDATE public.hitos h
   SET fecha_real = d.fecha, estado = 'HECHO', modificado = now(),
       notas = concat_ws(E'\n', nullif(h.notas, ''), 'Fecha calculada: montaje (ART) + 2 años.')
  FROM destino d
 WHERE h.id = d.hito AND h.fecha_real IS NULL;

-- las que siguen sin fecha de RD
SELECT e.codigo
  FROM public.v_estructuras e
 WHERE e.recepcion = 'RD'
   AND NOT EXISTS (SELECT 1 FROM public.hitos h WHERE h.estructura_id = e.id AND h.nombre = 'Recepción definitiva' AND h.fecha_real IS NOT NULL)
 ORDER BY 1;
COMMIT;
