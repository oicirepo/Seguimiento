-- Parte 67: una inspección de mantenimiento se marca como realizada solo si tiene lo necesario.
--  Desde la inspección anterior (o desde la recepción definitiva, si es la primera) hasta la fecha que se marca, tiene que haber:
--   · una entrada en el cuaderno de mantenimiento de esa estructura,
--   · una medición de verticalidad de mantenimiento,
--   · y en los mástiles, además, una medición de tensiones de mantenimiento (en los monopolos no).
--  Además, una misma estructura no puede tener dos inspecciones el mismo día (dos estructuras distintas sí).
-- Se puede correr más de una vez. Después: Refresh schema cache.

-- lo que falta para marcar la inspección de una estructura en una fecha (lista vacía = se puede)
CREATE OR REPLACE FUNCTION public.faltantes_inspeccion(p_estructura integer, p_fecha date)
RETURNS text[] LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_desde date; v_mastil boolean; v_falta text[] := '{}';
BEGIN
  IF public.rol_web() IS NULL THEN RAISE EXCEPTION 'Tu usuario no está habilitado'; END IF;
  SELECT upper(coalesce("ESTRUCTURA", '')) ~ '^M[ÁA]STIL' INTO v_mastil FROM public."Estructuras OICI Obra" WHERE fid = p_estructura;
  -- desde el día siguiente a la inspección anterior; si no hay, desde la recepción definitiva
  SELECT max(fecha) + 1 INTO v_desde FROM public.mantenimientos WHERE estructura_id = p_estructura AND fecha < p_fecha;
  IF v_desde IS NULL THEN
    SELECT fecha_real INTO v_desde FROM public.hitos WHERE estructura_id = p_estructura AND nombre = 'Recepción definitiva' ORDER BY id LIMIT 1;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.cuaderno WHERE estructura_id = p_estructura AND origen = 'mantenimiento'
                 AND fecha <= p_fecha AND (v_desde IS NULL OR fecha >= v_desde)) THEN
    v_falta := array_append(v_falta, 'una entrada en el cuaderno de mantenimiento');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.mediciones WHERE estructura_id = p_estructura AND origen = 'mantenimiento'
                 AND tipo IN ('verticalidad_mastil', 'verticalidad_monopolo') AND fecha <= p_fecha AND (v_desde IS NULL OR fecha >= v_desde)) THEN
    v_falta := array_append(v_falta, 'la medición de verticalidad');
  END IF;
  IF v_mastil AND NOT EXISTS (SELECT 1 FROM public.mediciones WHERE estructura_id = p_estructura AND origen = 'mantenimiento'
                 AND tipo = 'tension_riendas' AND fecha <= p_fecha AND (v_desde IS NULL OR fecha >= v_desde)) THEN
    v_falta := array_append(v_falta, 'la medición de tensiones');
  END IF;
  RETURN v_falta;
END $$;

CREATE OR REPLACE FUNCTION public.mant_realizado(p_estructura integer, p_fecha date, p_prevista date DEFAULT NULL::date)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_id bigint; v_falta text[];
BEGIN
  IF NOT public.puede_medir('mantenimiento') THEN
    RAISE EXCEPTION 'No tenés permiso para confirmar inspecciones';
  END IF;
  IF p_fecha IS NULL OR p_fecha > current_date THEN
    RAISE EXCEPTION 'La fecha de la inspección no puede ser futura';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public."Estructuras OICI Obra" WHERE fid = p_estructura AND "RECEPCIÓN" = 'RD') THEN
    RAISE EXCEPTION 'Las inspecciones son para estructuras con recepción definitiva';
  END IF;
  IF EXISTS (SELECT 1 FROM public.mantenimientos WHERE estructura_id = p_estructura AND fecha = p_fecha) THEN
    RAISE EXCEPTION 'Esta estructura ya tiene una inspección el %', to_char(p_fecha, 'DD/MM/YYYY');
  END IF;
  v_falta := public.faltantes_inspeccion(p_estructura, p_fecha);
  IF array_length(v_falta, 1) > 0 THEN
    RAISE EXCEPTION 'Para marcar la inspección falta %.', array_to_string(v_falta, ', ');
  END IF;
  INSERT INTO public.mantenimientos (estructura_id, fecha, fecha_prevista, autor, autor_id)
  VALUES (p_estructura, p_fecha, p_prevista,
          (SELECT nombre FROM public.usuarios_web WHERE user_id = auth.user_id()), auth.user_id())
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

REVOKE ALL ON FUNCTION public.faltantes_inspeccion(integer, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.faltantes_inspeccion(integer, date) TO authenticated;
REVOKE ALL ON FUNCTION public.mant_realizado(integer, date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mant_realizado(integer, date, date) TO authenticated;

NOTIFY pgrst, 'reload schema';
