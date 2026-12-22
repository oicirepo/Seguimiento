-- Parte 66: limpieza automática, una vez por semana, de las fotos y audios de entradas del cuaderno borradas.
--  - Una entrada borrada se puede recuperar con Deshacer durante 30 días, con sus fotos y audios.
--    Pasados 30 días desde que se borró, sus fotos y audios se eliminan.
--  - La web llama a limpieza_semanal() al entrar; la base la ejecuta solo si pasaron 7 días desde la última vez.
-- Se puede correr más de una vez. Después: Refresh schema cache.

CREATE TABLE IF NOT EXISTS public.tareas_periodicas (
  nombre text PRIMARY KEY,
  ultima timestamptz,
  resultado text
);
ALTER TABLE public.tareas_periodicas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tareas_periodicas FROM PUBLIC, anon, authenticated;

-- adjuntos sueltos: cuenta desde que se borró la entrada (historial); si no hay registro, desde que se subió
CREATE OR REPLACE FUNCTION public.limpiar_adjuntos_sueltos() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE n integer;
BEGIN
  DELETE FROM public.cuaderno_adjuntos a
   WHERE NOT EXISTS (SELECT 1 FROM public.cuaderno c WHERE c.id = a.nota_id)
     AND coalesce((SELECT max(h.cuando) FROM public.historial h
                    WHERE h.tabla = 'cuaderno' AND h.op = 'DELETE' AND h.objeto_id = a.nota_id), a.creado) < now() - interval '30 days';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

CREATE OR REPLACE FUNCTION public.limpieza_semanal() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_ultima timestamptz; n integer;
BEGIN
  IF NOT (public.rol_web() IS NOT NULL OR public.rol_mant() IS NOT NULL) THEN RETURN NULL; END IF;
  INSERT INTO public.tareas_periodicas (nombre) VALUES ('adjuntos_sueltos') ON CONFLICT DO NOTHING;
  SELECT ultima INTO v_ultima FROM public.tareas_periodicas WHERE nombre = 'adjuntos_sueltos' FOR UPDATE SKIP LOCKED;
  IF NOT FOUND OR (v_ultima IS NOT NULL AND v_ultima > now() - interval '7 days') THEN RETURN NULL; END IF;
  n := public.limpiar_adjuntos_sueltos();
  UPDATE public.tareas_periodicas SET ultima = now(), resultado = n || ' adjuntos eliminados' WHERE nombre = 'adjuntos_sueltos';
  RETURN n;
END $$;

REVOKE ALL ON FUNCTION public.limpiar_adjuntos_sueltos() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.limpieza_semanal() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.limpieza_semanal() TO authenticated;

NOTIFY pgrst, 'reload schema';
