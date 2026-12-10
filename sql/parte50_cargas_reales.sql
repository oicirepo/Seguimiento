-- Parte 50: cargas reales de cada estructura (Mantenimiento OICI).
-- Una fila por estructura con la lista de antenas que tiene instaladas (antena, altura, cantidad,
-- medidas o comentario y peso unitario en kg). La web la compara con las cargas previstas del perfil.
-- Las ven todos los usuarios habilitados; las cambian los editores de mantenimiento, el jefe y el administrador.
-- Se puede correr más de una vez. Después: Refresh schema cache en la Data API.
CREATE TABLE IF NOT EXISTS public.cargas_reales (
  estructura_id integer PRIMARY KEY,
  cargas jsonb NOT NULL DEFAULT '[]'::jsonb,
  autor text,
  autor_id text,
  modificado timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.cargas_reales ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS web_ver ON public.cargas_reales;
CREATE POLICY web_ver ON public.cargas_reales FOR SELECT TO authenticated USING (public.rol_web() IS NOT NULL);
GRANT SELECT ON public.cargas_reales TO authenticated;

CREATE OR REPLACE FUNCTION public.cargas_reales_de(p_estructura integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF public.rol_web() IS NULL THEN RAISE EXCEPTION 'Tu usuario no está habilitado'; END IF;
  RETURN coalesce((SELECT jsonb_build_object('cargas', c.cargas, 'autor', c.autor, 'modificado', c.modificado)
                     FROM public.cargas_reales c WHERE c.estructura_id = p_estructura),
                  jsonb_build_object('cargas', '[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.cargas_reales_de(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cargas_reales_de(integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.guardar_cargas_reales(p_estructura integer, p_cargas jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.puede_medir('mantenimiento') THEN
    RAISE EXCEPTION 'No tenés permiso para cambiar las cargas reales';
  END IF;
  IF jsonb_typeof(coalesce(p_cargas, '[]'::jsonb)) <> 'array' THEN RAISE EXCEPTION 'Las cargas tienen que ser una lista'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public."Estructuras OICI Obra" WHERE fid = p_estructura) THEN
    RAISE EXCEPTION 'No se encontró la estructura %', p_estructura;
  END IF;
  INSERT INTO public.cargas_reales (estructura_id, cargas, autor, autor_id, modificado)
  VALUES (p_estructura, coalesce(p_cargas, '[]'::jsonb),
          (SELECT nombre FROM public.usuarios_web WHERE user_id = auth.user_id()), auth.user_id(), now())
  ON CONFLICT (estructura_id) DO UPDATE SET cargas = EXCLUDED.cargas, autor = EXCLUDED.autor,
    autor_id = EXCLUDED.autor_id, modificado = now();
END $$;
REVOKE ALL ON FUNCTION public.guardar_cargas_reales(integer, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.guardar_cargas_reales(integer, jsonb) TO authenticated;
