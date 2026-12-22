-- Parte 65: subir al cuaderno con mala señal sin que se dupliquen las entradas ni las fotos.
--  - Cada entrada nueva lleva una clave que arma el celular; si la subida se corta y se reintenta (a mano o sola),
--    se sigue con la misma entrada en vez de crear otra.
--  - Cada foto o audio también lleva su clave; además, la misma foto no se guarda dos veces en la misma entrada.
--  - Limpieza de lo que ya quedó repetido: fotos idénticas dentro de una misma entrada (queda la primera) y copias sueltas
--    de entradas repetidas que ya se borraron.
-- Se puede correr más de una vez. Después: Refresh schema cache.

ALTER TABLE public.cuaderno ADD COLUMN IF NOT EXISTS clave_cliente text;
CREATE UNIQUE INDEX IF NOT EXISTS cuaderno_clave_cliente_uq ON public.cuaderno(clave_cliente) WHERE clave_cliente IS NOT NULL;
ALTER TABLE public.cuaderno_adjuntos ADD COLUMN IF NOT EXISTS clave_cliente text;
ALTER TABLE public.cuaderno_adjuntos ADD COLUMN IF NOT EXISTS huella text;
UPDATE public.cuaderno_adjuntos SET huella = md5(datos) WHERE huella IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS cuaderno_adjuntos_clave_uq ON public.cuaderno_adjuntos(clave_cliente) WHERE clave_cliente IS NOT NULL;

-- lo ya repetido: la misma foto dos veces en la misma entrada
DELETE FROM public.cuaderno_adjuntos a USING public.cuaderno_adjuntos b
 WHERE a.nota_id = b.nota_id AND a.huella = b.huella AND a.id > b.id;
-- y las copias que quedaron colgando de entradas repetidas ya borradas, cuando esa foto ya está en una entrada que sigue
DELETE FROM public.cuaderno_adjuntos a
 WHERE NOT EXISTS (SELECT 1 FROM public.cuaderno c WHERE c.id = a.nota_id)
   AND EXISTS (SELECT 1 FROM public.cuaderno_adjuntos b JOIN public.cuaderno c ON c.id = b.nota_id WHERE b.huella = a.huella);

DROP FUNCTION IF EXISTS public.cuaderno_agregar(integer, integer, date, text, text, text);
CREATE OR REPLACE FUNCTION public.cuaderno_agregar(p_estructura integer, p_obra integer, p_fecha date, p_tipo text, p_texto text,
  p_origen text DEFAULT 'obra', p_clave text DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_id integer;
BEGIN
  IF NOT public.puede_medir(coalesce(p_origen, 'obra')) THEN RAISE EXCEPTION 'No tenés permiso para escribir en este cuaderno'; END IF;
  IF p_clave IS NOT NULL THEN
    SELECT id INTO v_id FROM public.cuaderno WHERE clave_cliente = p_clave;
    IF v_id IS NOT NULL THEN RETURN v_id; END IF;   -- reintento: es la misma entrada
  END IF;
  INSERT INTO public.cuaderno (estructura_id, obra_id, fecha, tipo, texto, autor, origen, clave_cliente)
  VALUES (p_estructura, p_obra, coalesce(p_fecha, current_date), coalesce(p_tipo, 'NOTA'), coalesce(p_texto, ''), public.nombre_usuario(), coalesce(p_origen, 'obra'), p_clave)
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

DROP FUNCTION IF EXISTS public.adjunto_agregar(integer, text, text, text, integer, integer, numeric, text, integer);
CREATE OR REPLACE FUNCTION public.adjunto_agregar(p_nota integer, p_tipo text, p_mime text, p_datos text,
  p_ancho integer DEFAULT NULL, p_alto integer DEFAULT NULL, p_duracion numeric DEFAULT NULL, p_transcripcion text DEFAULT NULL,
  p_orden integer DEFAULT 0, p_clave text DEFAULT NULL)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_origen text; v_id bigint; v_datos bytea := decode(p_datos, 'base64'); v_huella text;
BEGIN
  SELECT origen INTO v_origen FROM public.cuaderno WHERE id = p_nota;
  IF v_origen IS NULL THEN RAISE EXCEPTION 'No existe esa entrada del cuaderno'; END IF;
  IF NOT public.puede_medir(v_origen) THEN RAISE EXCEPTION 'No tenés permiso para escribir en este cuaderno'; END IF;
  v_huella := md5(v_datos);
  -- reintento (misma clave) o la misma foto otra vez en esta entrada: no se repite
  SELECT id INTO v_id FROM public.cuaderno_adjuntos
   WHERE (p_clave IS NOT NULL AND clave_cliente = p_clave) OR (nota_id = p_nota AND huella = v_huella) LIMIT 1;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;
  INSERT INTO public.cuaderno_adjuntos (nota_id, tipo, mime, datos, ancho, alto, duracion_s, transcripcion, orden, autor, clave_cliente, huella)
  VALUES (p_nota, p_tipo, p_mime, v_datos, p_ancho, p_alto, p_duracion, nullif(btrim(p_transcripcion), ''), coalesce(p_orden, 0), public.nombre_usuario(), p_clave, v_huella)
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

REVOKE ALL ON FUNCTION public.cuaderno_agregar(integer, integer, date, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.adjunto_agregar(integer, text, text, text, integer, integer, numeric, text, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cuaderno_agregar(integer, integer, date, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adjunto_agregar(integer, text, text, text, integer, integer, numeric, text, integer, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
