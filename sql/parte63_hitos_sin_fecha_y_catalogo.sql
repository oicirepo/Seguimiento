-- Parte 63:
--  1) Hitos sin fecha: marcar un hito como hecho sin fecha ya no pone la fecha de hoy en Inicio, Fin de obra ni Fin previsto.
--  2) Estructuras existentes ingresadas desde Mantenimiento: estructura_existente() deja todos los hitos hechos sin fecha
--     (salvo la recepción definitiva y el fin de obra, si se dan). Los editores de Mantenimiento pueden agregar estructuras.
--  3) Catálogo: al editar un objeto, los objetos ya cargados en estructuras toman los datos nuevos
--     (nombre, peso y medidas), salvo los datos que se habían cambiado a mano en ese objeto.
-- Se puede correr más de una vez. Después: Refresh schema cache.

CREATE OR REPLACE FUNCTION public.actualizar_etapa() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_est       integer := COALESCE(NEW.estructura_id, OLD.estructura_id);
  v_obra      integer := COALESCE(NEW.obra_id, OLD.obra_id);
  -- el hito que cambió
  v_nombre    text    := COALESCE(NEW.nombre, OLD.nombre);
  v_hito_et   smallint := COALESCE(NEW.etapa, OLD.etapa);
  v_hecho     boolean := TG_OP <> 'DELETE' AND NEW.estado = 'HECHO';
  v_es_impl   boolean := COALESCE(NEW.nombre, OLD.nombre) ILIKE 'Implanta%';
  -- estado de todos los hitos de la estructura
  v_impl      boolean;
  v_base      smallint;
  v_ok_horm   boolean;
  v_ok_mont   boolean;
  v_infra     boolean;
  v_infra_cur boolean;
  v_rd        boolean;
  v_rprov     boolean;
  v_iniciada  boolean;
  v_fecha_fin date;
  v_etapa     smallint;
  v_cerrada   boolean;
  v_antes     smallint;
  v_estado    text;
BEGIN
  IF v_est IS NOT NULL THEN
    SELECT bool_or(estado = 'HECHO' AND nombre ILIKE 'Implanta%'),
           COALESCE(max(etapa) FILTER (WHERE estado = 'HECHO' AND etapa BETWEEN 2 AND 4), 1),
           COALESCE(bool_or(estado IN ('HECHO', 'NO APLICA') AND etapa = 3), false),
           COALESCE(bool_or(estado IN ('HECHO', 'NO APLICA') AND etapa = 4), false),
           COALESCE(bool_or(estado = 'HECHO' AND etapa = 5), false),
           COALESCE(bool_or(estado = 'EN CURSO' AND etapa = 5), false),
           COALESCE(bool_or(estado = 'HECHO' AND etapa = 6), false),
           COALESCE(bool_or(estado = 'HECHO' AND nombre ILIKE 'Recepción provisoria%'), false),
           COALESCE(bool_or(estado IN ('HECHO', 'EN CURSO') AND etapa BETWEEN 3 AND 5), false),
           max(fecha_real) FILTER (WHERE estado = 'HECHO' AND etapa BETWEEN 3 AND 5)
      INTO v_impl, v_base, v_ok_horm, v_ok_mont, v_infra, v_infra_cur, v_rd, v_rprov, v_iniciada, v_fecha_fin
    FROM public.hitos WHERE estructura_id = v_est;
    v_impl := COALESCE(v_impl, false);

    -- la obra se cierra solo con infraestructura + hormigonado + montaje
    v_cerrada := v_infra AND v_ok_horm AND v_ok_mont;
    -- infraestructura "en curso" antes del montaje: se ve como Obra de infraestructura (4)
    v_etapa := CASE WHEN v_cerrada AND v_rd THEN 6 WHEN v_cerrada THEN 5
                    WHEN v_infra_cur THEN greatest(v_base, 4) ELSE v_base END;

    SELECT "ETAPA", "ESTADO" INTO v_antes, v_estado FROM public."Estructuras OICI Obra" WHERE fid = v_est;

    -- situación: al crear la estructura (INSERT) no se toca la que trae
    IF TG_OP <> 'INSERT' THEN
      v_estado := CASE
        WHEN v_cerrada THEN 'FIN'
        WHEN v_impl OR v_iniciada THEN 'CONS'
        WHEN v_es_impl OR v_hito_et BETWEEN 3 AND 5 THEN 'PROY'
        ELSE v_estado END;
    END IF;

    UPDATE public."Estructuras OICI Obra" o SET
      "ETAPA"  = v_etapa,
      "ESTADO" = v_estado,
      "RECEPCIÓN" = CASE WHEN v_etapa >= 6 THEN 'RD'
                         WHEN v_rprov AND COALESCE(o."RECEPCIÓN", '') = '' THEN 'RP'
                         ELSE o."RECEPCIÓN" END
    WHERE o.fid = v_est;

    IF TG_OP <> 'INSERT' THEN
      -- FECHA INICIO sigue al hito de implantación
      IF v_es_impl THEN
        UPDATE public."Estructuras OICI Obra"
           SET "FECHA INICIO" = CASE WHEN v_hecho THEN NEW.fecha_real END
         WHERE fid = v_est;
      END IF;
      -- FECHA FIN: se pone al cerrarse y se borra si se reabre
      IF v_cerrada AND (COALESCE(v_antes, 0) < 5 OR v_hito_et BETWEEN 3 AND 5) THEN
        UPDATE public."Estructuras OICI Obra" SET "FECHA FIN" = v_fecha_fin WHERE fid = v_est;
      ELSIF NOT v_cerrada AND COALESCE(v_antes, 0) >= 5 THEN
        UPDATE public."Estructuras OICI Obra" SET "FECHA FIN" = NULL WHERE fid = v_est;
      END IF;
    END IF;

  ELSIF v_obra IS NOT NULL THEN
    -- Obras: igual que antes
    SELECT COALESCE(max(etapa) FILTER (WHERE estado = 'HECHO'), 1) INTO v_etapa
    FROM public.hitos WHERE obra_id = v_obra;
    UPDATE public."Obras" o SET
      "ETAPA"  = v_etapa,
      "Estado" = CASE WHEN v_etapa >= 5 THEN 'FIN'
                      WHEN v_etapa >= 3 THEN 'CONS'
                      WHEN o."Estado" = 'FIN' AND TG_OP <> 'INSERT' THEN 'CONS'
                      ELSE o."Estado" END
    WHERE o.fid = v_obra;
  END IF;
  RETURN NULL;
END $$;;

CREATE OR REPLACE FUNCTION public.fin_pliego_por_implantacion() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_est   integer := COALESCE(NEW.estructura_id, OLD.estructura_id);
  v_antes date;
  v_ahora date;
BEGIN
  IF v_est IS NULL OR COALESCE(NEW.nombre, OLD.nombre) NOT ILIKE 'Implant%' THEN RETURN NULL; END IF;
  IF TG_OP <> 'INSERT' AND OLD.estado = 'HECHO' THEN v_antes := OLD.fecha_real; END IF;
  IF TG_OP <> 'DELETE' AND NEW.estado = 'HECHO' THEN v_ahora := NEW.fecha_real; END IF;
  IF v_antes IS NOT DISTINCT FROM v_ahora THEN RETURN NULL; END IF;

  UPDATE public."Estructuras OICI Obra" e
     SET "FIN PREVISTO" = (v_ahora + public.plazo_pliego())::date
   WHERE e.fid = v_est
     AND (e."FIN PREVISTO" IS NULL
          OR (v_antes IS NOT NULL AND e."FIN PREVISTO" = (v_antes + public.plazo_pliego())::date))
     AND e."FIN PREVISTO" IS DISTINCT FROM (v_ahora + public.plazo_pliego())::date;
  RETURN NULL;
END $$;;

CREATE OR REPLACE FUNCTION public.catalogo_editar(p_id bigint, p jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE a public.catalogo_objetos; v_emp text[] := public.empresas_de(p); v_cambios text; v_n integer;
BEGIN
  IF NOT public.es_editor_oici() THEN RAISE EXCEPTION 'Solo los editores pueden cambiar el catálogo'; END IF;
  SELECT * INTO a FROM public.catalogo_objetos WHERE id = p_id AND eliminado IS NULL;
  IF a.id IS NULL THEN RAISE EXCEPTION 'Ese objeto no está en el catálogo'; END IF;
  IF cardinality(v_emp) = 0 OR btrim(coalesce(p->>'nombre', '')) = '' THEN RAISE EXCEPTION 'Falta la empresa o el nombre del objeto'; END IF;
  UPDATE public.catalogo_objetos SET empresa = v_emp[1], empresas = v_emp, tipo = coalesce(nullif(btrim(p->>'tipo'), ''), 'Otro'),
    nombre = btrim(p->>'nombre'), marca = nullif(btrim(p->>'marca'), ''), modelo = nullif(btrim(p->>'modelo'), ''),
    dimensiones = coalesce(public.texto_medidas(p), nullif(btrim(p->>'dimensiones'), '')), ancho_mm = nullif(p->>'ancho_mm', '')::numeric,
    prof_mm = nullif(p->>'prof_mm', '')::numeric, alto_mm = nullif(p->>'alto_mm', '')::numeric, diametro_cm = nullif(p->>'diametro_cm', '')::numeric,
    peso = nullif(p->>'peso', '')::numeric, nota = nullif(btrim(p->>'nota'), ''),
    modificado_por = public.nombre_usuario(), modificado = now()
  WHERE id = p_id;
  -- qué cambió, para el registro
  SELECT string_agg(c, '; ') INTO v_cambios FROM (VALUES
    (CASE WHEN a.empresas IS DISTINCT FROM v_emp THEN 'empresas: ' || coalesce(array_to_string(a.empresas, ', '), '—') || ' → ' || array_to_string(v_emp, ', ') END),
    (CASE WHEN a.nombre IS DISTINCT FROM btrim(p->>'nombre') THEN 'nombre: ' || a.nombre || ' → ' || btrim(p->>'nombre') END),
    (CASE WHEN a.tipo IS DISTINCT FROM coalesce(nullif(btrim(p->>'tipo'), ''), 'Otro') THEN 'tipo: ' || coalesce(a.tipo, '—') || ' → ' || coalesce(nullif(btrim(p->>'tipo'), ''), 'Otro') END),
    (CASE WHEN a.peso IS DISTINCT FROM nullif(p->>'peso', '')::numeric THEN 'peso: ' || coalesce(a.peso::text, '—') || ' → ' || coalesce(p->>'peso', '—') || ' kg' END),
    (CASE WHEN a.ancho_mm IS DISTINCT FROM nullif(p->>'ancho_mm', '')::numeric OR a.prof_mm IS DISTINCT FROM nullif(p->>'prof_mm', '')::numeric OR a.alto_mm IS DISTINCT FROM nullif(p->>'alto_mm', '')::numeric
          THEN 'medidas (ancho × prof. × alto): ' || coalesce(a.ancho_mm::text, '—') || ' × ' || coalesce(a.prof_mm::text, '—') || ' × ' || coalesce(a.alto_mm::text, '—') || ' → ' || coalesce(p->>'ancho_mm', '—') || ' × ' || coalesce(p->>'prof_mm', '—') || ' × ' || coalesce(p->>'alto_mm', '—') || ' mm' END),
    (CASE WHEN a.diametro_cm IS DISTINCT FROM nullif(p->>'diametro_cm', '')::numeric THEN 'diámetro: ' || coalesce(a.diametro_cm::text, '—') || ' → ' || coalesce(p->>'diametro_cm', '—') || ' cm' END),
    (CASE WHEN a.marca IS DISTINCT FROM nullif(btrim(p->>'marca'), '') OR a.modelo IS DISTINCT FROM nullif(btrim(p->>'modelo'), '') THEN 'marca o modelo' END),
    (CASE WHEN a.nota IS DISTINCT FROM nullif(btrim(p->>'nota'), '') THEN 'nota' END)) t(c) WHERE c IS NOT NULL;
  -- los objetos ya cargados en estructuras (instalados o propuestos) toman los datos nuevos del catálogo;
  -- un dato que se había cambiado a mano en ese objeto (distinto del catálogo anterior) se respeta
  UPDATE public.objetos_estructura o SET
      nombre      = CASE WHEN o.nombre IS NOT DISTINCT FROM a.nombre THEN c.nombre ELSE o.nombre END,
      peso        = CASE WHEN o.peso IS NOT DISTINCT FROM a.peso THEN c.peso ELSE o.peso END,
      ancho_mm    = CASE WHEN o.ancho_mm IS NOT DISTINCT FROM a.ancho_mm THEN c.ancho_mm ELSE o.ancho_mm END,
      prof_mm     = CASE WHEN o.prof_mm IS NOT DISTINCT FROM a.prof_mm THEN c.prof_mm ELSE o.prof_mm END,
      alto_mm     = CASE WHEN o.alto_mm IS NOT DISTINCT FROM a.alto_mm THEN c.alto_mm ELSE o.alto_mm END,
      diametro_cm = CASE WHEN o.diametro_cm IS NOT DISTINCT FROM a.diametro_cm THEN c.diametro_cm ELSE o.diametro_cm END,
      medidas     = CASE WHEN o.medidas IS NOT DISTINCT FROM a.dimensiones THEN c.dimensiones ELSE o.medidas END
    FROM public.catalogo_objetos c
   WHERE c.id = p_id AND o.objeto_id = p_id AND o.estado IN ('instalado', 'propuesto', 'retiro_propuesto')
     AND (o.nombre, o.peso, o.ancho_mm, o.prof_mm, o.alto_mm, o.diametro_cm, o.medidas)
         IS DISTINCT FROM (c.nombre, c.peso, c.ancho_mm, c.prof_mm, c.alto_mm, c.diametro_cm, c.dimensiones);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n > 0 THEN v_cambios := concat_ws('; ', v_cambios, v_n || CASE WHEN v_n = 1 THEN ' objeto cargado actualizado' ELSE ' objetos cargados actualizados' END); END IF;
  PERFORM public.anotar_objeto(NULL, NULL, p_id, 'catalogo_editar', btrim(p->>'nombre') || coalesce(' — ' || v_cambios, ' — sin cambios'));
END $$;;

CREATE OR REPLACE FUNCTION public.estructura_existente(p_estructura integer, p_fin date DEFAULT NULL, p_rd date DEFAULT NULL) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
-- Estructura ya construida que se ingresa desde Mantenimiento: todos sus hitos quedan hechos SIN fecha,
-- salvo la recepción definitiva (si se da) y el fin de obra (si se da).
BEGIN
  IF coalesce(public.rol_web(), '') <> 'EDITOR' AND coalesce(public.rol_mant(), '') <> 'EDITOR' THEN
    RAISE EXCEPTION 'No tenés permiso para ingresar estructuras existentes';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public."Estructuras OICI Obra" WHERE fid = p_estructura) THEN RAISE EXCEPTION 'No existe esa estructura'; END IF;
  UPDATE public.hitos SET estado = 'HECHO', fecha_real = CASE WHEN nombre = 'Recepción definitiva' THEN p_rd END, modificado = now()
   WHERE estructura_id = p_estructura;
  UPDATE public."Estructuras OICI Obra" SET "FECHA FIN" = p_fin, "FECHA INICIO" = NULL, "FIN PREVISTO" = NULL, "ESTADO" = 'FIN', "RECEPCIÓN" = 'RD'
   WHERE fid = p_estructura;
END $$;

CREATE OR REPLACE FUNCTION public.crear_punto(p_capa text, p_lat double precision, p_lon double precision, p_datos jsonb) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
DECLARE
  v_tabla  text;
  v_geom   geometry;
  v_wgs    geometry;
  v_lat    double precision;
  v_lon    double precision;
  v_z      double precision;
  v_dim    integer;
  v_tipo   text;
  v_datos  jsonb;
  v_cols   text;
  v_nuevo  integer;
BEGIN
  v_datos := coalesce(p_datos, '{}'::jsonb);
  -- editores de Proyectos; en Mantenimiento, sus editores pueden ingresar estructuras existentes
  IF coalesce(public.rol_web(), '') <> 'EDITOR' AND NOT (p_capa = 'estructura' AND coalesce(public.rol_mant(), '') = 'EDITOR') THEN
    RAISE EXCEPTION 'Solo un usuario con permiso de editor puede agregar puntos';
  END IF;
  v_tabla := CASE p_capa WHEN 'estructura' THEN 'Estructuras OICI Obra' WHEN 'obra' THEN 'Obras'
                         WHEN 'relevamiento' THEN 'Relevamiento' WHEN 'amojonamiento' THEN 'Amojonamiento' END;
  IF v_tabla IS NULL THEN
    RAISE EXCEPTION 'Capa desconocida: %', p_capa;
  END IF;
  IF p_lat IS NULL OR p_lon IS NULL OR p_lat NOT BETWEEN -36 AND -29 OR p_lon NOT BETWEEN -59.5 AND -52 THEN
    RAISE EXCEPTION 'Las coordenadas (%, %) quedan fuera de Uruguay. Revisá que la latitud vaya primero.', p_lat, p_lon;
  END IF;
  IF p_capa IN ('estructura', 'obra') AND nullif(trim(v_datos->>'CÓDIGO'), '') IS NULL THEN
    RAISE EXCEPTION 'Falta el código';
  END IF;

  BEGIN
    v_z := nullif(replace(trim(v_datos->>'Z'), ',', '.'), '')::double precision;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'La Z tiene que ser un número en metros (ej. 34.5)';
  END;

  SELECT coord_dimension, upper(type) INTO v_dim, v_tipo
  FROM geometry_columns WHERE f_table_schema = 'public' AND f_table_name = v_tabla AND f_geometry_column = 'geom';

  v_geom := ST_Transform(ST_SetSRID(ST_MakePoint(p_lon, p_lat), 4326), 31981);
  IF coalesce(v_dim, 2) >= 3 OR (v_tipo LIKE '%Z' OR p_capa = 'estructura') THEN
    v_geom := ST_SetSRID(ST_MakePoint(ST_X(v_geom), ST_Y(v_geom), coalesce(v_z, 0)), 31981);
  END IF;
  IF v_tipo LIKE 'MULTI%' THEN
    v_geom := ST_Multi(v_geom);
  END IF;

  v_wgs := ST_Transform(ST_Centroid(ST_Force2D(v_geom)), 4326);
  v_lat := ST_Y(v_wgs);
  v_lon := ST_X(v_wgs);
  IF p_capa = 'amojonamiento' THEN
    v_datos := v_datos || jsonb_build_object('X', ST_X(ST_Centroid(v_geom)), 'Y', ST_Y(ST_Centroid(v_geom)));
  ELSIF p_capa = 'relevamiento' THEN
    v_datos := v_datos || jsonb_build_object('LAT', v_lat, 'LONG', v_lon,
      'MAPS', 'https://www.google.com/maps/search/?api=1&query=' || v_lat::text || ',' || v_lon::text);
    IF v_z IS NOT NULL THEN
      v_datos := v_datos || jsonb_build_object('Z', v_z);
    ELSE
      v_datos := v_datos - 'Z';
    END IF;
  ELSE
    v_datos := v_datos || jsonb_build_object('LAT', v_lat, 'LONG', v_lon,
      'Maps', 'https://www.google.com/maps/dir/?api=1&destination=' || v_lat::text || '%2C' || v_lon::text || '&travelmode=driving',
      'WAZE', 'https://waze.com/ul?ll=' || v_lat::text || ',' || v_lon::text || '&navigate=yes',
      'Waze', 'https://waze.com/ul?ll=' || v_lat::text || ',' || v_lon::text || '&navigate=yes');
  END IF;

  SELECT string_agg(quote_ident(k), ', ') INTO v_cols
  FROM jsonb_object_keys(v_datos) AS k
  WHERE k NOT IN ('fid', 'geom', 'ETAPA')
    AND EXISTS (SELECT 1 FROM information_schema.columns c
                WHERE c.table_schema = 'public' AND c.table_name = v_tabla AND c.column_name = k);

  IF v_cols IS NULL THEN
    EXECUTE format('INSERT INTO public.%I (geom) VALUES ($1) RETURNING fid', v_tabla) USING v_geom INTO v_nuevo;
  ELSE
    EXECUTE format('INSERT INTO public.%I (%s, geom) SELECT %s, $2 FROM jsonb_populate_record(NULL::public.%I, $1) RETURNING fid',
                   v_tabla, v_cols, v_cols, v_tabla)
      USING v_datos, v_geom INTO v_nuevo;
  END IF;
  RETURN v_nuevo;
END $_$;

REVOKE ALL ON FUNCTION public.estructura_existente(integer, date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.estructura_existente(integer, date, date) TO authenticated;
NOTIFY pgrst, 'reload schema';
