-- Parte 59: medidas de los objetos en tres campos: ancho, profundidad y alto (mm), más el diámetro (cm).
-- Sirven para dibujar cada objeto en planta (ancho × profundidad) y en alzado (ancho × alto).
-- En el catálogo y en los objetos instalados. Las medidas que ya estaban escritas («alto x ancho x profundidad»,
-- como en el pliego) se pasan a los tres campos. El texto de medidas se sigue armando solo, para verlo y exportarlo.
-- Necesita las partes 51, 52 y 57. Se puede correr más de una vez. Después: Refresh schema cache en la Data API.
BEGIN;
ALTER TABLE public.catalogo_objetos ADD COLUMN IF NOT EXISTS ancho_mm numeric, ADD COLUMN IF NOT EXISTS prof_mm numeric, ADD COLUMN IF NOT EXISTS alto_mm numeric;
ALTER TABLE public.objetos_estructura ADD COLUMN IF NOT EXISTS ancho_mm numeric, ADD COLUMN IF NOT EXISTS prof_mm numeric,
  ADD COLUMN IF NOT EXISTS alto_mm numeric, ADD COLUMN IF NOT EXISTS diametro_cm numeric;

-- «2550 x 399 x 196» (alto x ancho x profundidad) → los tres números
CREATE OR REPLACE FUNCTION public.medidas_de_texto(t text) RETURNS numeric[]
LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT CASE WHEN m IS NULL THEN NULL ELSE ARRAY[replace(m[1], ',', '.')::numeric, replace(m[2], ',', '.')::numeric, replace(m[3], ',', '.')::numeric] END
  FROM (SELECT regexp_match(coalesce(t, ''), '(\d+(?:[.,]\d+)?)\s*(?:mm)?\s*[x×X]\s*(\d+(?:[.,]\d+)?)\s*(?:mm)?\s*[x×X]\s*(\d+(?:[.,]\d+)?)') AS m) x
$$;
-- el texto de medidas a partir de los campos: «ancho × prof. × alto mm» y/o «Ø diámetro cm»
CREATE OR REPLACE FUNCTION public.texto_medidas(p jsonb) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT nullif(concat_ws(' · ',
    CASE WHEN coalesce(p->>'ancho_mm', p->>'prof_mm', p->>'alto_mm', '') <> ''
         THEN coalesce(nullif(p->>'ancho_mm', ''), '—') || ' × ' || coalesce(nullif(p->>'prof_mm', ''), '—') || ' × ' || coalesce(nullif(p->>'alto_mm', ''), '—') || ' mm (an × pr × al)' END,
    CASE WHEN coalesce(p->>'diametro_cm', '') <> '' THEN 'Ø ' || (p->>'diametro_cm') || ' cm' END), '')
$$;

UPDATE public.catalogo_objetos c SET alto_mm = m[1], ancho_mm = m[2], prof_mm = m[3]
  FROM (SELECT id, public.medidas_de_texto(dimensiones) AS m FROM public.catalogo_objetos) x
 WHERE x.id = c.id AND x.m IS NOT NULL AND c.ancho_mm IS NULL AND c.prof_mm IS NULL AND c.alto_mm IS NULL;
UPDATE public.objetos_estructura o SET alto_mm = m[1], ancho_mm = m[2], prof_mm = m[3]
  FROM (SELECT id, public.medidas_de_texto(medidas) AS m FROM public.objetos_estructura) x
 WHERE x.id = o.id AND x.m IS NOT NULL AND o.ancho_mm IS NULL AND o.prof_mm IS NULL AND o.alto_mm IS NULL;
-- los objetos instalados desde el catálogo sin medidas propias toman las del catálogo
UPDATE public.objetos_estructura o SET ancho_mm = c.ancho_mm, prof_mm = c.prof_mm, alto_mm = c.alto_mm, diametro_cm = coalesce(o.diametro_cm, c.diametro_cm)
  FROM public.catalogo_objetos c
 WHERE c.id = o.objeto_id AND o.ancho_mm IS NULL AND o.prof_mm IS NULL AND o.alto_mm IS NULL;

CREATE OR REPLACE FUNCTION public.catalogo_crear(p jsonb) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_id bigint; v_emp text[] := public.empresas_de(p);
BEGIN
  IF NOT public.es_editor_oici() THEN RAISE EXCEPTION 'Solo los editores pueden agregar objetos al catálogo'; END IF;
  IF cardinality(v_emp) = 0 OR btrim(coalesce(p->>'nombre', '')) = '' THEN RAISE EXCEPTION 'Falta la empresa o el nombre del objeto'; END IF;
  INSERT INTO public.catalogo_objetos (empresa, empresas, tipo, nombre, marca, modelo, dimensiones, ancho_mm, prof_mm, alto_mm, diametro_cm, peso, nota, creado_por)
  VALUES (v_emp[1], v_emp, coalesce(nullif(btrim(p->>'tipo'), ''), 'Otro'), btrim(p->>'nombre'), nullif(btrim(p->>'marca'), ''),
          nullif(btrim(p->>'modelo'), ''), coalesce(public.texto_medidas(p), nullif(btrim(p->>'dimensiones'), '')),
          nullif(p->>'ancho_mm', '')::numeric, nullif(p->>'prof_mm', '')::numeric, nullif(p->>'alto_mm', '')::numeric, nullif(p->>'diametro_cm', '')::numeric,
          nullif(p->>'peso', '')::numeric, nullif(btrim(p->>'nota'), ''), public.nombre_usuario())
  RETURNING id INTO v_id;
  PERFORM public.anotar_objeto(NULL, NULL, v_id, 'catalogo_crear', array_to_string(v_emp, ', ') || ' · ' || (p->>'nombre'));
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.catalogo_crear(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.catalogo_crear(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.catalogo_editar(p_id bigint, p jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE a public.catalogo_objetos; v_emp text[] := public.empresas_de(p); v_cambios text;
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
  PERFORM public.anotar_objeto(NULL, NULL, p_id, 'catalogo_editar', btrim(p->>'nombre') || coalesce(' — ' || v_cambios, ' — sin cambios'));
END $$;
REVOKE ALL ON FUNCTION public.catalogo_editar(bigint, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.catalogo_editar(bigint, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.objeto_agregar(p_estructura integer, p jsonb) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_id bigint; v_oficina boolean := public.puede_medir('mantenimiento');
  v_empresa text := btrim(coalesce(p->>'empresa', '')); v_nombre text := btrim(coalesce(p->>'nombre', ''));
BEGIN
  IF public.rol_web() IS NULL THEN RAISE EXCEPTION 'Tu usuario no está habilitado'; END IF;
  IF v_empresa = '' OR v_nombre = '' THEN RAISE EXCEPTION 'Falta la empresa o el objeto'; END IF;
  IF NOT v_oficina AND NOT public.es_empresa_propia(v_empresa) THEN
    RAISE EXCEPTION 'Los objetos de cositio los carga la oficina; vos podés proponer objetos de %', coalesce(public.empresa_propia(), 'la empresa');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public."Estructuras OICI Obra" WHERE fid = p_estructura) THEN
    RAISE EXCEPTION 'No se encontró la estructura %', p_estructura;
  END IF;
  INSERT INTO public.objetos_estructura (estructura_id, objeto_id, empresa, nombre, altura, cantidad, peso, medidas, ancho_mm, prof_mm, alto_mm, diametro_cm, nota, estado,
                                         cargado_por, propuesto_por, propuesto)
  VALUES (p_estructura, nullif(p->>'objeto_id', '')::bigint, v_empresa, v_nombre, nullif(p->>'altura', '')::numeric,
          coalesce(nullif(p->>'cantidad', '')::numeric, 1), nullif(p->>'peso', '')::numeric, coalesce(public.texto_medidas(p), nullif(btrim(p->>'medidas'), '')),
          nullif(p->>'ancho_mm', '')::numeric, nullif(p->>'prof_mm', '')::numeric, nullif(p->>'alto_mm', '')::numeric, nullif(p->>'diametro_cm', '')::numeric,
          nullif(btrim(p->>'nota'), ''), CASE WHEN v_oficina THEN 'instalado' ELSE 'propuesto' END,
          public.nombre_usuario(), CASE WHEN v_oficina THEN NULL ELSE public.nombre_usuario() END, CASE WHEN v_oficina THEN NULL ELSE now() END)
  RETURNING id INTO v_id;
  PERFORM public.anotar_objeto(p_estructura, v_id, nullif(p->>'objeto_id', '')::bigint,
    CASE WHEN v_oficina THEN 'instalar' ELSE 'proponer_instalar' END,
    coalesce(p->>'cantidad', '1') || ' × ' || v_empresa || ' · ' || v_nombre || coalesce(' a ' || (p->>'altura') || ' m', ''));
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.objeto_agregar(integer, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.objeto_agregar(integer, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.objeto_editar(p_id bigint, p jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE a public.objetos_estructura; v_cambios text;
BEGIN
  IF NOT public.puede_medir('mantenimiento') THEN RAISE EXCEPTION 'Los objetos instalados los cambia la oficina de mantenimiento'; END IF;
  SELECT * INTO a FROM public.objetos_estructura WHERE id = p_id;
  IF a.id IS NULL THEN RAISE EXCEPTION 'No se encontró ese objeto'; END IF;
  IF btrim(coalesce(p->>'empresa', '')) = '' OR btrim(coalesce(p->>'nombre', '')) = '' THEN RAISE EXCEPTION 'Falta la empresa o el objeto'; END IF;
  UPDATE public.objetos_estructura SET empresa = btrim(p->>'empresa'), nombre = btrim(p->>'nombre'),
    objeto_id = CASE WHEN p ? 'objeto_id' THEN nullif(p->>'objeto_id', '')::bigint ELSE objeto_id END,
    altura = nullif(p->>'altura', '')::numeric, cantidad = coalesce(nullif(p->>'cantidad', '')::numeric, 1),
    peso = nullif(p->>'peso', '')::numeric, medidas = coalesce(public.texto_medidas(p), nullif(btrim(p->>'medidas'), '')),
    ancho_mm = nullif(p->>'ancho_mm', '')::numeric, prof_mm = nullif(p->>'prof_mm', '')::numeric, alto_mm = nullif(p->>'alto_mm', '')::numeric,
    diametro_cm = nullif(p->>'diametro_cm', '')::numeric, nota = nullif(btrim(p->>'nota'), '')
  WHERE id = p_id;
  SELECT string_agg(c, '; ') INTO v_cambios FROM (VALUES
    (CASE WHEN a.empresa IS DISTINCT FROM btrim(p->>'empresa') THEN 'empresa: ' || a.empresa || ' → ' || btrim(p->>'empresa') END),
    (CASE WHEN a.nombre IS DISTINCT FROM btrim(p->>'nombre') THEN 'objeto: ' || a.nombre || ' → ' || btrim(p->>'nombre') END),
    (CASE WHEN a.altura IS DISTINCT FROM nullif(p->>'altura', '')::numeric THEN 'altura: ' || coalesce(a.altura::text, '—') || ' → ' || coalesce(p->>'altura', '—') || ' m' END),
    (CASE WHEN a.cantidad IS DISTINCT FROM coalesce(nullif(p->>'cantidad', '')::numeric, 1) THEN 'cantidad: ' || a.cantidad || ' → ' || coalesce(p->>'cantidad', '1') END),
    (CASE WHEN a.peso IS DISTINCT FROM nullif(p->>'peso', '')::numeric THEN 'peso: ' || coalesce(a.peso::text, '—') || ' → ' || coalesce(p->>'peso', '—') || ' kg' END),
    (CASE WHEN a.ancho_mm IS DISTINCT FROM nullif(p->>'ancho_mm', '')::numeric OR a.prof_mm IS DISTINCT FROM nullif(p->>'prof_mm', '')::numeric
          OR a.alto_mm IS DISTINCT FROM nullif(p->>'alto_mm', '')::numeric OR a.diametro_cm IS DISTINCT FROM nullif(p->>'diametro_cm', '')::numeric THEN 'medidas' END),
    (CASE WHEN a.nota IS DISTINCT FROM nullif(btrim(p->>'nota'), '') THEN 'nota' END)) t(c) WHERE c IS NOT NULL;
  PERFORM public.anotar_objeto(a.estructura_id, p_id, a.objeto_id, 'editar', btrim(p->>'nombre') || coalesce(' — ' || v_cambios, ' — sin cambios'));
END $$;
REVOKE ALL ON FUNCTION public.objeto_editar(bigint, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.objeto_editar(bigint, jsonb) TO authenticated;

SELECT tipo, count(*) AS objetos, count(ancho_mm) AS con_medidas, count(diametro_cm) AS con_diametro
  FROM public.catalogo_objetos WHERE eliminado IS NULL GROUP BY tipo ORDER BY tipo;
COMMIT;
