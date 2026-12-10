-- Parte 52: catálogo de objetos editable desde Ajustes y con varias empresas por objeto.
-- - «empresas»: las empresas que usan el objeto (un mismo RRU puede ser de Tigo y de Claro).
--   Al cargar una carga real solo se ofrecen los objetos de la empresa elegida.
-- - catalogo_editar: cualquier editor cambia cualquier dato del objeto; queda en el registro qué cambió y quién.
-- Necesita la parte 51. Se puede correr más de una vez. Después: Refresh schema cache en la Data API.
ALTER TABLE public.catalogo_objetos ADD COLUMN IF NOT EXISTS empresas text[];
ALTER TABLE public.catalogo_objetos ADD COLUMN IF NOT EXISTS modificado_por text;
ALTER TABLE public.catalogo_objetos ADD COLUMN IF NOT EXISTS modificado timestamptz;
UPDATE public.catalogo_objetos SET empresas = ARRAY[empresa] WHERE empresas IS NULL OR cardinality(empresas) = 0;

-- empresas de un pedido: la lista «empresas», o si no viene, «empresa»; sin vacías ni repetidas
CREATE OR REPLACE FUNCTION public.empresas_de(p jsonb) RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT coalesce(array_agg(DISTINCT e ORDER BY e), '{}')
  FROM (SELECT btrim(x) AS e FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(p->'empresas') = 'array' THEN p->'empresas'
                                                                 ELSE jsonb_build_array(coalesce(p->>'empresa', '')) END) x) y
  WHERE e <> ''
$$;

CREATE OR REPLACE FUNCTION public.catalogo_crear(p jsonb) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_id bigint; v_emp text[] := public.empresas_de(p);
BEGIN
  IF NOT public.es_editor_oici() THEN RAISE EXCEPTION 'Solo los editores pueden agregar objetos al catálogo'; END IF;
  IF cardinality(v_emp) = 0 OR btrim(coalesce(p->>'nombre', '')) = '' THEN RAISE EXCEPTION 'Falta la empresa o el nombre del objeto'; END IF;
  INSERT INTO public.catalogo_objetos (empresa, empresas, tipo, nombre, marca, modelo, dimensiones, diametro_cm, peso, nota, creado_por)
  VALUES (v_emp[1], v_emp, coalesce(nullif(btrim(p->>'tipo'), ''), 'Otro'), btrim(p->>'nombre'), nullif(btrim(p->>'marca'), ''),
          nullif(btrim(p->>'modelo'), ''), nullif(btrim(p->>'dimensiones'), ''), nullif(p->>'diametro_cm', '')::numeric,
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
    dimensiones = nullif(btrim(p->>'dimensiones'), ''), diametro_cm = nullif(p->>'diametro_cm', '')::numeric,
    peso = nullif(p->>'peso', '')::numeric, nota = nullif(btrim(p->>'nota'), ''),
    modificado_por = public.nombre_usuario(), modificado = now()
  WHERE id = p_id;
  -- qué cambió, para el registro
  SELECT string_agg(c, '; ') INTO v_cambios FROM (VALUES
    (CASE WHEN a.empresas IS DISTINCT FROM v_emp THEN 'empresas: ' || coalesce(array_to_string(a.empresas, ', '), '—') || ' → ' || array_to_string(v_emp, ', ') END),
    (CASE WHEN a.nombre IS DISTINCT FROM btrim(p->>'nombre') THEN 'nombre: ' || a.nombre || ' → ' || btrim(p->>'nombre') END),
    (CASE WHEN a.tipo IS DISTINCT FROM coalesce(nullif(btrim(p->>'tipo'), ''), 'Otro') THEN 'tipo: ' || coalesce(a.tipo, '—') || ' → ' || coalesce(nullif(btrim(p->>'tipo'), ''), 'Otro') END),
    (CASE WHEN a.peso IS DISTINCT FROM nullif(p->>'peso', '')::numeric THEN 'peso: ' || coalesce(a.peso::text, '—') || ' → ' || coalesce(p->>'peso', '—') || ' kg' END),
    (CASE WHEN a.dimensiones IS DISTINCT FROM nullif(btrim(p->>'dimensiones'), '') THEN 'medidas: ' || coalesce(a.dimensiones, '—') || ' → ' || coalesce(nullif(btrim(p->>'dimensiones'), ''), '—') END),
    (CASE WHEN a.diametro_cm IS DISTINCT FROM nullif(p->>'diametro_cm', '')::numeric THEN 'diámetro: ' || coalesce(a.diametro_cm::text, '—') || ' → ' || coalesce(p->>'diametro_cm', '—') || ' cm' END),
    (CASE WHEN a.marca IS DISTINCT FROM nullif(btrim(p->>'marca'), '') OR a.modelo IS DISTINCT FROM nullif(btrim(p->>'modelo'), '') THEN 'marca o modelo' END),
    (CASE WHEN a.nota IS DISTINCT FROM nullif(btrim(p->>'nota'), '') THEN 'nota' END)) t(c) WHERE c IS NOT NULL;
  PERFORM public.anotar_objeto(NULL, NULL, p_id, 'catalogo_editar', btrim(p->>'nombre') || coalesce(' — ' || v_cambios, ' — sin cambios'));
END $$;
REVOKE ALL ON FUNCTION public.catalogo_editar(bigint, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.catalogo_editar(bigint, jsonb) TO authenticated;

-- registro del catálogo (lo que no es de una estructura): para la pantalla de Ajustes
CREATE OR REPLACE FUNCTION public.registro_catalogo() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF public.rol_web() IS NULL THEN RAISE EXCEPTION 'Tu usuario no está habilitado'; END IF;
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.cuando DESC)
                   FROM (SELECT * FROM public.registro_objetos WHERE estructura_id IS NULL ORDER BY cuando DESC LIMIT 200) r), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.registro_catalogo() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registro_catalogo() TO authenticated;
