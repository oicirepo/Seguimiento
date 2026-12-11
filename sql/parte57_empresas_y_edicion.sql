-- Parte 57: empresas editables, objetos instalados editables.
-- - Tabla «empresas»: nombre y si es la empresa propia (la que pueden proponer desde afuera de la oficina; hoy Antel).
--   Cualquier editor crea, renombra o elimina empresas. Renombrar cambia el catálogo y los objetos instalados;
--   si el nombre nuevo ya existe, se unen (por ejemplo, Movistar → Tigo). Queda en el registro.
-- - La regla «solo se propone la empresa propia» ya no depende del nombre Antel: sale de la tabla.
-- - objeto_editar: la oficina cambia cualquier dato de un objeto instalado; queda en el registro qué cambió.
-- Necesita la parte 51 (y la 52). Se puede correr más de una vez. Después: Refresh schema cache en la Data API.
BEGIN;
CREATE TABLE IF NOT EXISTS public.empresas (
  nombre text PRIMARY KEY,
  propia boolean NOT NULL DEFAULT false,
  creado_por text,
  creado timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.empresas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS web_ver ON public.empresas;
CREATE POLICY web_ver ON public.empresas FOR SELECT TO authenticated USING (public.rol_web() IS NOT NULL);
GRANT SELECT ON public.empresas TO authenticated;
-- las que ya se usan, más Antel (propia), Tigo y Claro
INSERT INTO public.empresas (nombre, propia, creado_por)
SELECT e, upper(e) = 'ANTEL', 'Actualización de la base' FROM (
  SELECT unnest(ARRAY['Antel', 'Tigo', 'Claro']) e
  UNION SELECT unnest(coalesce(empresas, ARRAY[empresa])) FROM public.catalogo_objetos WHERE eliminado IS NULL
  UNION SELECT empresa FROM public.objetos_estructura) x
WHERE btrim(coalesce(e, '')) <> '' AND upper(e) <> 'SIN EMPRESA'
ON CONFLICT (nombre) DO NOTHING;

CREATE OR REPLACE FUNCTION public.empresa_propia() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT nombre FROM public.empresas WHERE propia ORDER BY nombre LIMIT 1
$$;
CREATE OR REPLACE FUNCTION public.es_empresa_propia(p text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.empresas WHERE propia AND upper(nombre) = upper(btrim(coalesce(p, ''))))
$$;
GRANT EXECUTE ON FUNCTION public.empresa_propia() TO authenticated;
GRANT EXECUTE ON FUNCTION public.es_empresa_propia(text) TO authenticated;

-- crear (p_viejo nulo) o renombrar / unir; p_propia marca la empresa propia (una sola)
CREATE OR REPLACE FUNCTION public.empresa_guardar(p_viejo text, p_nuevo text, p_propia boolean DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_nuevo text := btrim(coalesce(p_nuevo, '')); v_viejo text := nullif(btrim(coalesce(p_viejo, '')), ''); v_existe text;
BEGIN
  IF NOT public.es_editor_oici() THEN RAISE EXCEPTION 'Solo los editores pueden cambiar las empresas'; END IF;
  IF v_nuevo = '' THEN RAISE EXCEPTION 'Falta el nombre de la empresa'; END IF;
  SELECT nombre INTO v_existe FROM public.empresas WHERE upper(nombre) = upper(v_nuevo) AND (v_viejo IS NULL OR upper(nombre) <> upper(v_viejo));
  IF v_viejo IS NULL THEN
    IF v_existe IS NOT NULL THEN RAISE EXCEPTION 'Ya existe la empresa %', v_existe; END IF;
    INSERT INTO public.empresas (nombre, propia, creado_por) VALUES (v_nuevo, coalesce(p_propia, false), public.nombre_usuario());
    PERFORM public.anotar_objeto(NULL, NULL, NULL, 'empresa_crear', v_nuevo);
  ELSE
    IF NOT EXISTS (SELECT 1 FROM public.empresas WHERE nombre = v_viejo) THEN
      INSERT INTO public.empresas (nombre, creado_por) VALUES (v_viejo, public.nombre_usuario());
    END IF;
    IF v_existe IS NOT NULL THEN v_nuevo := v_existe; END IF;   -- unir con la que ya existe
    IF v_nuevo <> v_viejo THEN
      UPDATE public.objetos_estructura SET empresa = v_nuevo WHERE empresa = v_viejo;
      UPDATE public.catalogo_objetos SET empresas = (SELECT array_agg(DISTINCT x ORDER BY x) FROM unnest(array_replace(coalesce(empresas, ARRAY[empresa]), v_viejo, v_nuevo)) x),
             empresa = CASE WHEN empresa = v_viejo THEN v_nuevo ELSE empresa END
       WHERE v_viejo = ANY (coalesce(empresas, ARRAY[empresa]));
      IF v_existe IS NOT NULL THEN
        UPDATE public.empresas SET propia = propia OR (SELECT propia FROM public.empresas WHERE nombre = v_viejo) WHERE nombre = v_nuevo;
        DELETE FROM public.empresas WHERE nombre = v_viejo;
        PERFORM public.anotar_objeto(NULL, NULL, NULL, 'empresa_unir', v_viejo || ' → ' || v_nuevo);
      ELSE
        UPDATE public.empresas SET nombre = v_nuevo WHERE nombre = v_viejo;
        PERFORM public.anotar_objeto(NULL, NULL, NULL, 'empresa_renombrar', v_viejo || ' → ' || v_nuevo);
      END IF;
    END IF;
  END IF;
  IF p_propia IS NOT NULL THEN
    UPDATE public.empresas SET propia = (nombre = v_nuevo AND p_propia) WHERE propia OR nombre = v_nuevo;
    IF p_propia THEN PERFORM public.anotar_objeto(NULL, NULL, NULL, 'empresa_propia', v_nuevo); END IF;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.empresa_guardar(text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.empresa_guardar(text, text, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.empresa_borrar(p_nombre text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.es_editor_oici() THEN RAISE EXCEPTION 'Solo los editores pueden cambiar las empresas'; END IF;
  IF EXISTS (SELECT 1 FROM public.objetos_estructura WHERE empresa = p_nombre AND estado IN ('instalado', 'propuesto', 'retiro_propuesto'))
     OR EXISTS (SELECT 1 FROM public.catalogo_objetos WHERE eliminado IS NULL AND p_nombre = ANY (coalesce(empresas, ARRAY[empresa]))) THEN
    RAISE EXCEPTION 'La empresa % tiene objetos en el catálogo o instalados: renombrala o unila con otra', p_nombre;
  END IF;
  DELETE FROM public.empresas WHERE nombre = p_nombre;
  PERFORM public.anotar_objeto(NULL, NULL, NULL, 'empresa_borrar', p_nombre);
END $$;
REVOKE ALL ON FUNCTION public.empresa_borrar(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.empresa_borrar(text) TO authenticated;

-- empresas con cuántos objetos tienen en el catálogo y en las estructuras
CREATE OR REPLACE FUNCTION public.empresas_lista() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF public.rol_web() IS NULL THEN RAISE EXCEPTION 'Tu usuario no está habilitado'; END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('nombre', e.nombre, 'propia', e.propia,
      'catalogo', (SELECT count(*) FROM public.catalogo_objetos c WHERE c.eliminado IS NULL AND e.nombre = ANY (coalesce(c.empresas, ARRAY[c.empresa]))),
      'instalados', (SELECT count(*) FROM public.objetos_estructura o WHERE o.empresa = e.nombre AND o.estado IN ('instalado', 'retiro_propuesto')))
    ORDER BY e.propia DESC, e.nombre) FROM public.empresas e), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.empresas_lista() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.empresas_lista() TO authenticated;

-- instalar o proponer: la oficina instala directo; los demás solo proponen objetos de la empresa propia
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
  INSERT INTO public.objetos_estructura (estructura_id, objeto_id, empresa, nombre, altura, cantidad, peso, medidas, nota, estado,
                                         cargado_por, propuesto_por, propuesto)
  VALUES (p_estructura, nullif(p->>'objeto_id', '')::bigint, v_empresa, v_nombre, nullif(p->>'altura', '')::numeric,
          coalesce(nullif(p->>'cantidad', '')::numeric, 1), nullif(p->>'peso', '')::numeric, nullif(btrim(p->>'medidas'), ''),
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

-- retirar (oficina) o proponer el retiro (los demás, solo la empresa propia); deshacer una propuesta propia
CREATE OR REPLACE FUNCTION public.objeto_retirar(p_id bigint, p_nota text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r public.objetos_estructura; v_oficina boolean := public.puede_medir('mantenimiento');
BEGIN
  IF public.rol_web() IS NULL THEN RAISE EXCEPTION 'Tu usuario no está habilitado'; END IF;
  SELECT * INTO r FROM public.objetos_estructura WHERE id = p_id;
  IF r.id IS NULL THEN RAISE EXCEPTION 'No se encontró ese objeto'; END IF;
  IF r.estado = 'propuesto' THEN
    -- una propuesta de instalación todavía no aprobada: la retira quien la hizo o la oficina
    IF NOT (v_oficina OR r.propuesto_por = public.nombre_usuario()) THEN RAISE EXCEPTION 'Esa propuesta es de otra persona'; END IF;
    UPDATE public.objetos_estructura SET estado = 'rechazado', resuelto_por = public.nombre_usuario(), resuelto = now() WHERE id = p_id;
    PERFORM public.anotar_objeto(r.estructura_id, p_id, r.objeto_id, 'cancelar_propuesta', r.empresa || ' · ' || r.nombre || coalesce(' — ' || p_nota, ''));
    RETURN;
  END IF;
  IF r.estado NOT IN ('instalado', 'retiro_propuesto') THEN RAISE EXCEPTION 'Ese objeto ya no está instalado'; END IF;
  IF v_oficina THEN
    UPDATE public.objetos_estructura SET estado = 'retirado', resuelto_por = public.nombre_usuario(), resuelto = now() WHERE id = p_id;
    PERFORM public.anotar_objeto(r.estructura_id, p_id, r.objeto_id, 'retirar', r.cantidad || ' × ' || r.empresa || ' · ' || r.nombre || coalesce(' — ' || p_nota, ''));
  ELSE
    IF NOT public.es_empresa_propia(r.empresa) THEN RAISE EXCEPTION 'Solo podés proponer el retiro de objetos de %', coalesce(public.empresa_propia(), 'la empresa'); END IF;
    UPDATE public.objetos_estructura SET estado = 'retiro_propuesto', propuesto_por = public.nombre_usuario(), propuesto = now() WHERE id = p_id;
    PERFORM public.anotar_objeto(r.estructura_id, p_id, r.objeto_id, 'proponer_retiro', r.cantidad || ' × ' || r.empresa || ' · ' || r.nombre || coalesce(' — ' || p_nota, ''));
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.objeto_retirar(bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.objeto_retirar(bigint, text) TO authenticated;


-- editar un objeto instalado (la oficina): cualquier dato; queda en el registro qué cambió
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
    peso = nullif(p->>'peso', '')::numeric, medidas = nullif(btrim(p->>'medidas'), ''), nota = nullif(btrim(p->>'nota'), '')
  WHERE id = p_id;
  SELECT string_agg(c, '; ') INTO v_cambios FROM (VALUES
    (CASE WHEN a.empresa IS DISTINCT FROM btrim(p->>'empresa') THEN 'empresa: ' || a.empresa || ' → ' || btrim(p->>'empresa') END),
    (CASE WHEN a.nombre IS DISTINCT FROM btrim(p->>'nombre') THEN 'objeto: ' || a.nombre || ' → ' || btrim(p->>'nombre') END),
    (CASE WHEN a.altura IS DISTINCT FROM nullif(p->>'altura', '')::numeric THEN 'altura: ' || coalesce(a.altura::text, '—') || ' → ' || coalesce(p->>'altura', '—') || ' m' END),
    (CASE WHEN a.cantidad IS DISTINCT FROM coalesce(nullif(p->>'cantidad', '')::numeric, 1) THEN 'cantidad: ' || a.cantidad || ' → ' || coalesce(p->>'cantidad', '1') END),
    (CASE WHEN a.peso IS DISTINCT FROM nullif(p->>'peso', '')::numeric THEN 'peso: ' || coalesce(a.peso::text, '—') || ' → ' || coalesce(p->>'peso', '—') || ' kg' END),
    (CASE WHEN a.medidas IS DISTINCT FROM nullif(btrim(p->>'medidas'), '') THEN 'medidas' END),
    (CASE WHEN a.nota IS DISTINCT FROM nullif(btrim(p->>'nota'), '') THEN 'nota' END)) t(c) WHERE c IS NOT NULL;
  PERFORM public.anotar_objeto(a.estructura_id, p_id, a.objeto_id, 'editar', btrim(p->>'nombre') || coalesce(' — ' || v_cambios, ' — sin cambios'));
END $$;
REVOKE ALL ON FUNCTION public.objeto_editar(bigint, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.objeto_editar(bigint, jsonb) TO authenticated;
COMMIT;
