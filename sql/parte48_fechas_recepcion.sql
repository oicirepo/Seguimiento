-- Parte 48: fechas de recepción definitiva (columna F. Recepcion del ART), una por estructura.
-- Se guardan en el hito «Recepción definitiva» de cada estructura, igual que desde la web
-- (fecha real y estado HECHO). Con esto Mantenimiento OICI calcula la próxima inspección.
-- Solo completa los hitos que todavía no tienen fecha: no pisa ninguna fecha ya cargada.
BEGIN;
WITH fechas(codigo, fecha) AS (VALUES
  ('12A', DATE '2026-06-12'),
  ('12D', DATE '2026-06-15'),
  ('370', DATE '2024-10-03'),
  ('37A', DATE '2026-05-25'),
  ('80A', DATE '2025-08-13'),
  ('ABO', DATE '2024-01-17'),
  ('ABT', DATE '2024-01-17'),
  ('BRK', DATE '2024-11-11'),
  ('BTR', DATE '2024-11-27'),
  ('CDP', DATE '2026-06-12'),
  ('CEI', DATE '2024-03-05'),
  ('CPN', DATE '2026-06-15'),
  ('CSJ', DATE '2024-11-27'),
  ('CUH', DATE '2024-11-11'),
  ('CYT', DATE '2024-11-11'),
  ('DJO', DATE '2024-01-17'),
  ('EPH', DATE '2024-10-16'),
  ('EPV', DATE '2024-11-27'),
  ('GAE', DATE '2026-06-15'),
  ('GBD', DATE '2026-04-22'),
  ('GCU', DATE '2026-04-22'),
  ('GUB', DATE '2026-04-21'),
  ('GVG', DATE '2026-06-12'),
  ('IDA', DATE '2024-03-06'),
  ('JSO', DATE '2024-11-11'),
  ('LAH', DATE '2024-08-14'),
  ('LGY', DATE '2024-11-27'),
  ('LLU', DATE '2024-03-05'),
  ('LPB', DATE '2026-06-12'),
  ('MNU', DATE '2024-11-11'),
  ('MTV', DATE '2026-04-21'),
  ('MV8', DATE '2026-05-25'),
  ('PBN', DATE '2024-10-03'),
  ('PCB', DATE '2024-01-17'),
  ('PCY', DATE '2026-05-20'),
  ('PD1', DATE '2025-08-13'),
  ('PDO', DATE '2025-08-13'),
  ('PNV', DATE '2024-08-14'),
  ('PRR', DATE '2026-06-15'),
  ('PSR', DATE '2026-04-21'),
  ('PUB', DATE '2024-11-27'),
  ('R6F', DATE '2026-03-24'),
  ('RDZ', DATE '2026-03-24'),
  ('SBY', DATE '2026-06-15'),
  ('SCW', DATE '2024-11-11'),
  ('SLY', DATE '2024-12-04'),
  ('SQA', DATE '2024-11-11'),
  ('SWO', DATE '2026-04-22'),
  ('SWP', DATE '2026-04-22'),
  ('SWT', DATE '2026-04-22'),
  ('TAA', DATE '2026-06-12'),
  ('TL5', DATE '2026-06-12'),
  ('TQN', DATE '2024-11-27'),
  ('TR2', DATE '2026-03-24'),
  ('VDR', DATE '2024-11-27'),
  ('VIT', DATE '2024-11-11'),
  ('VMQ', DATE '2026-05-25')
), destino AS (
  SELECT DISTINCT ON (e.id) h.id AS hito, f.fecha
  FROM fechas f
  JOIN public.v_estructuras e ON upper(trim(e.codigo)) = f.codigo
  JOIN public.hitos h ON h.estructura_id = e.id AND h.nombre = 'Recepción definitiva'
  ORDER BY e.id, h.id
)
UPDATE public.hitos h SET fecha_real = d.fecha, estado = 'HECHO', modificado = now()
FROM destino d WHERE h.id = d.hito AND h.fecha_real IS NULL;

-- resumen: estructuras con RD, cuántas tienen fecha y cuántas no
SELECT count(*) FILTER (WHERE fecha_rd IS NOT NULL) AS con_fecha, count(*) FILTER (WHERE fecha_rd IS NULL) AS sin_fecha
FROM (SELECT e.id, (SELECT h.fecha_real FROM public.hitos h WHERE h.estructura_id = e.id AND h.nombre = 'Recepción definitiva' ORDER BY h.id LIMIT 1) AS fecha_rd
      FROM public.v_estructuras e WHERE e.recepcion = 'RD') x;
COMMIT;
