-- Parte 53: en el catálogo de objetos, los RRU y las AAU son del tipo «Radio».
-- Queda en el registro del catálogo. Se puede correr más de una vez.
WITH cambiados AS (
  UPDATE public.catalogo_objetos SET tipo = 'Radio' WHERE tipo IN ('RRU', 'AAU') RETURNING id, nombre
)
INSERT INTO public.registro_objetos (objeto_id, accion, detalle, quien)
SELECT id, 'catalogo_editar', nombre || ' — tipo: RRU/AAU → Radio', 'Actualización de la base' FROM cambiados;
