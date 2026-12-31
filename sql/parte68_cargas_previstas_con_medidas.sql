-- Parte 68: las cargas previstas de los perfiles pasan a tener las medidas en números.
--  Antes las medidas iban escritas en el comentario («3000 x 500 x 200 · nivel 1», «Ø 1200 · 6 m bajo el tope»).
--  Ahora cada carga tiene su forma y sus medidas en campos aparte; en el comentario queda solo el resto («nivel 1»):
--   · caja (cubo): ancho_mm, alto_mm y prof_mm. Tres números = alto x ancho x prof. (como el pliego);
--     dos números = el mayor es el alto y el menor el ancho.
--   · cilíndrica (parábolas): diametro_cm y prof_mm. Ø sin unidad = mm (Ø 600 → 60 cm).
--   · sin medidas en el comentario: parábolas, grillas y estándar (por el nombre) son cilíndricas y, si el nombre
--     trae el diámetro en metros («PARÁBOLA (2.0M)»), se toma de ahí; las demás quedan como caja, sin medidas.
--  Las cargas que ya tienen forma no se tocan. No cambia ninguna tabla: los perfiles guardan sus datos en jsonb.
-- Se puede correr más de una vez. No hace falta Refresh schema cache.

CREATE OR REPLACE FUNCTION public._carga_con_medidas(c jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $$
DECLARE
  t text := coalesce(c->>'comentario', '');
  m text[]; a numeric; b numeric; d numeric; resto text;
  re_diam text := '[ØøΦ⌀]\s*(\d+(?:[.,]\d+)?)\s*(cm|mm|m(?![a-z]))?';
  re_caja text := '(\d+(?:[.,]\d+)?)\s*(?:mm)?\s*[x×X]\s*(\d+(?:[.,]\d+)?)\s*(?:mm)?(?:\s*[x×X]\s*(\d+(?:[.,]\d+)?))?\s*(?:mm)?';
BEGIN
  IF c ? 'forma' THEN RETURN c; END IF;
  m := regexp_match(t, re_diam, 'i');
  IF m IS NOT NULL THEN
    d := replace(m[1], ',', '.')::numeric;
    d := CASE lower(coalesce(m[2], 'mm')) WHEN 'cm' THEN d WHEN 'm' THEN d * 100 ELSE d / 10 END;
    c := c || jsonb_build_object('forma', 'cilindro', 'ancho_mm', '', 'alto_mm', '', 'prof_mm', '', 'diametro_cm', trim_scale(round(d, 1)));
    resto := regexp_replace(t, re_diam, '', 'i');
  ELSE
    m := regexp_match(t, re_caja);
    IF m IS NULL THEN
      -- sin medidas escritas: la forma sale del nombre de la antena (y el diámetro, si lo trae en metros)
      IF coalesce(c->>'antena', '') ~* '(PAR[ÁA]BOLA|GRID|ESTANDAR|EST[ÁA]NDAR|RADIOENLACE|\d\s*FT\M)' THEN
        m := regexp_match(c->>'antena', '\(\s*(\d+(?:[.,]\d+)?)\s*M\s*\)', 'i');
        RETURN c || jsonb_build_object('forma', 'cilindro', 'ancho_mm', '', 'alto_mm', '', 'prof_mm', '',
          'diametro_cm', CASE WHEN m IS NULL THEN '""'::jsonb ELSE to_jsonb(trim_scale(round(replace(m[1], ',', '.')::numeric * 100, 1))) END);
      END IF;
      RETURN c || jsonb_build_object('forma', 'caja', 'ancho_mm', coalesce(c->'ancho_mm', '""'::jsonb), 'alto_mm', coalesce(c->'alto_mm', '""'::jsonb),
        'prof_mm', coalesce(c->'prof_mm', '""'::jsonb), 'diametro_cm', '');
    END IF;
    a := replace(m[1], ',', '.')::numeric; b := replace(m[2], ',', '.')::numeric;
    IF m[3] IS NOT NULL THEN
      c := c || jsonb_build_object('forma', 'caja', 'alto_mm', a, 'ancho_mm', b, 'prof_mm', replace(m[3], ',', '.')::numeric, 'diametro_cm', '');
    ELSE
      c := c || jsonb_build_object('forma', 'caja', 'alto_mm', greatest(a, b), 'ancho_mm', least(a, b), 'prof_mm', '', 'diametro_cm', '');
    END IF;
    resto := regexp_replace(t, re_caja, '');
  END IF;
  resto := regexp_replace(resto, '^[\s·,;:-]+|[\s·,;:-]+$', '', 'g');
  RETURN c || jsonb_build_object('comentario', resto);
END $$;

UPDATE public.perfiles_medicion p
SET datos = jsonb_set(p.datos, '{cargas}',
  (SELECT coalesce(jsonb_agg(public._carga_con_medidas(x.c) ORDER BY x.n), '[]'::jsonb)
   FROM jsonb_array_elements(p.datos->'cargas') WITH ORDINALITY AS x(c, n)))
WHERE jsonb_typeof(p.datos->'cargas') = 'array'
  AND EXISTS (SELECT 1 FROM jsonb_array_elements(p.datos->'cargas') c WHERE NOT c ? 'forma');

DROP FUNCTION public._carga_con_medidas(jsonb);

-- para revisar: cada carga con su forma, medidas y lo que quedó en el comentario
SELECT p.nombre, c->>'altura' AS altura, c->>'antena' AS antena, c->>'forma' AS forma,
       c->>'ancho_mm' AS ancho_mm, c->>'alto_mm' AS alto_mm, c->>'prof_mm' AS prof_mm, c->>'diametro_cm' AS diametro_cm, c->>'comentario' AS comentario
FROM public.perfiles_medicion p, jsonb_array_elements(p.datos->'cargas') c
ORDER BY p.nombre, (c->>'altura')::numeric DESC NULLS LAST;
