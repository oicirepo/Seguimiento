-- =====================================================================
-- PARTE 38 — «Fin previsto pliego» sale de la Implantación (2 meses)   (Neon > SQL Editor > Run)
-- Requiere las partes 8 y 12. No cambia contraseñas. Se puede correr más de una vez.
-- Después de correrlo: Neon > Data API > "Refresh schema cache".
--
-- Estructuras OICI Obra:
--  * Al marcar el hito «Implantado», FIN PREVISTO = fecha de implantación + 2 meses,
--    si la estructura todavía no tenía fin previsto.
--  * Si se cambia la fecha de implantación (o se desmarca), el fin previsto se recalcula (o se borra)
--    solo si seguía siendo el automático. Una fecha cambiada a mano no se toca nunca.
--  * Las estructuras en obra que ya tienen la implantación hecha y no tienen fin previsto lo reciben ahora.
--    Los fines previstos ya cargados (y las estructuras terminadas) quedan como están.
--  * Obras: sin cambios.
-- El plazo está en public.plazo_pliego(): para cambiarlo, editá ese número y volvé a correr la función.
-- =====================================================================
BEGIN;

CREATE OR REPLACE FUNCTION public.plazo_pliego() RETURNS interval
LANGUAGE sql IMMUTABLE AS $fn$ SELECT interval '2 months' $fn$;

CREATE OR REPLACE FUNCTION public.fin_pliego_por_implantacion() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_est   integer := COALESCE(NEW.estructura_id, OLD.estructura_id);
  v_antes date;
  v_ahora date;
BEGIN
  IF v_est IS NULL OR COALESCE(NEW.nombre, OLD.nombre) NOT ILIKE 'Implant%' THEN RETURN NULL; END IF;
  IF TG_OP <> 'INSERT' AND OLD.estado = 'HECHO' THEN v_antes := OLD.fecha_real; END IF;
  IF TG_OP <> 'DELETE' AND NEW.estado = 'HECHO' THEN v_ahora := COALESCE(NEW.fecha_real, current_date); END IF;
  IF v_antes IS NOT DISTINCT FROM v_ahora THEN RETURN NULL; END IF;

  UPDATE public."Estructuras OICI Obra" e
     SET "FIN PREVISTO" = (v_ahora + public.plazo_pliego())::date
   WHERE e.fid = v_est
     AND (e."FIN PREVISTO" IS NULL
          OR (v_antes IS NOT NULL AND e."FIN PREVISTO" = (v_antes + public.plazo_pliego())::date))
     AND e."FIN PREVISTO" IS DISTINCT FROM (v_ahora + public.plazo_pliego())::date;
  RETURN NULL;
END $fn$;

DROP TRIGGER IF EXISTS hitos_fin_pliego ON public.hitos;
CREATE TRIGGER hitos_fin_pliego
  AFTER INSERT OR UPDATE OF estado, fecha_real OR DELETE ON public.hitos
  FOR EACH ROW EXECUTE FUNCTION public.fin_pliego_por_implantacion();

REVOKE ALL ON FUNCTION public.fin_pliego_por_implantacion() FROM PUBLIC;

-- Estructuras en obra con implantación hecha y sin fin previsto
UPDATE public."Estructuras OICI Obra" e
   SET "FIN PREVISTO" = (h.fecha_real + public.plazo_pliego())::date
  FROM public.hitos h
 WHERE h.estructura_id = e.fid AND h.nombre ILIKE 'Implant%' AND h.estado = 'HECHO' AND h.fecha_real IS NOT NULL
   AND e."FIN PREVISTO" IS NULL AND COALESCE(e."ESTADO", '') <> 'FIN';

COMMIT;
