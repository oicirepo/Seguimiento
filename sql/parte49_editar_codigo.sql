-- Parte 49: el código de estructuras y obras se puede cambiar desde la web.
-- editar_capa acepta también CÓDIGO: lo guarda en mayúsculas y sin espacios en los extremos,
-- y no deja un código vacío ni repetido en la misma capa. El cambio queda en el historial, como los demás.
-- Además corrige la estructura «80», que en realidad es PIV (Parque Industrial Ruta 5),
-- y le carga la fecha de recepción definitiva del ART (16/10/2024) si no tenía.
BEGIN;
CREATE OR REPLACE FUNCTION public.editar_capa(p_tipo text, p_id integer, p_cambios jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tabla     text;
  v_permitido text[];
  v_cols      text;
  v_n         integer;
  v_codigo    text;
BEGIN
  IF coalesce(public.rol_web(), '') <> 'EDITOR' THEN
    RAISE EXCEPTION 'Solo un usuario con permiso de editor puede cambiar datos';
  END IF;
  IF p_tipo = 'estructura' THEN
    v_tabla := 'Estructuras OICI Obra';
    v_permitido := ARRAY['CÓDIGO', 'ESTADO', 'ESTRUCTURA', 'LICITACIÓN', 'AÑO', 'D.O.', 'FECHA INICIO', 'FECHA FIN',
                         'RECEPCIÓN', 'PLANOS', 'OBSERVACIONES', 'FIN PREVISTO', 'FIN CORREGIDO', 'NOMBRE', 'OI', 'ART',
                         'CANDADO', 'NOTIFICACIÓN'];
  ELSIF p_tipo = 'obra' THEN
    v_tabla := 'Obras';
    v_permitido := ARRAY['CÓDIGO', 'Estado', 'Sala', 'Localidad', 'Departamento', 'Licitación', 'Tarea', 'Descripción',
                         'D.O.', 'Planos', 'FIN PREVISTO', 'FECHA FIN', 'OI', 'ART', 'CANDADO', 'NOMBRE'];
  ELSE
    RAISE EXCEPTION 'Capa desconocida: %', p_tipo;
  END IF;

  -- el código: en mayúsculas, no vacío y sin repetir en la misma capa
  IF p_cambios ? 'CÓDIGO' THEN
    v_codigo := upper(btrim(coalesce(p_cambios->>'CÓDIGO', '')));
    IF v_codigo = '' THEN RAISE EXCEPTION 'El código no puede quedar vacío'; END IF;
    EXECUTE format('SELECT count(*) FROM public.%I WHERE fid <> $1 AND upper(btrim("CÓDIGO")) = $2', v_tabla)
      INTO v_n USING p_id, v_codigo;
    IF v_n > 0 THEN RAISE EXCEPTION 'Ya hay otro elemento con el código %', v_codigo; END IF;
    p_cambios := jsonb_set(p_cambios, '{CÓDIGO}', to_jsonb(v_codigo));
  END IF;

  SELECT string_agg(quote_ident(k), ', ') INTO v_cols
  FROM jsonb_object_keys(coalesce(p_cambios, '{}'::jsonb)) AS k
  WHERE k = ANY (v_permitido)
    AND EXISTS (SELECT 1 FROM information_schema.columns c
                WHERE c.table_schema = 'public' AND c.table_name = v_tabla AND c.column_name = k);
  IF v_cols IS NULL THEN RAISE EXCEPTION 'No hay campos para cambiar'; END IF;

  EXECUTE format('UPDATE public.%I SET (%s) = (SELECT %s FROM jsonb_populate_record(NULL::public.%I, $1)) WHERE fid = $2',
                 v_tabla, v_cols, v_cols, v_tabla)
    USING p_cambios, p_id;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n = 0 THEN RAISE EXCEPTION 'No se encontró el elemento % en %', p_id, v_tabla; END IF;
END $function$;

-- 80 -> PIV (solo si todavía se llama 80 y no hay otra PIV)
UPDATE public."Estructuras OICI Obra" SET "CÓDIGO" = 'PIV'
 WHERE btrim("CÓDIGO") = '80' AND NOT EXISTS (SELECT 1 FROM public."Estructuras OICI Obra" WHERE upper(btrim("CÓDIGO")) = 'PIV');
-- fecha de recepción definitiva de PIV (columna F. Recepcion del ART), si no tenía
UPDATE public.hitos h SET fecha_real = DATE '2024-10-16', estado = 'HECHO', modificado = now()
 WHERE h.id = (SELECT h2.id FROM public.hitos h2 JOIN public."Estructuras OICI Obra" e ON e.fid = h2.estructura_id
               WHERE upper(btrim(e."CÓDIGO")) = 'PIV' AND h2.nombre = 'Recepción definitiva' ORDER BY h2.id LIMIT 1)
   AND h.fecha_real IS NULL;

SELECT e."CÓDIGO", e."RECEPCIÓN", (SELECT h.fecha_real FROM public.hitos h WHERE h.estructura_id = e.fid AND h.nombre = 'Recepción definitiva' ORDER BY h.id LIMIT 1) AS fecha_rd
  FROM public."Estructuras OICI Obra" e WHERE upper(btrim(e."CÓDIGO")) IN ('80', 'PIV');
COMMIT;
