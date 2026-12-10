-- Parte 55: en el perfil de mástil, la variante completa guarda solo los empalmes.
-- La verticalidad completa = niveles de riendas y antirrotor + empalmes, ordenados por altura (lo arma la web).
-- Pasa «niveles_completa» (parte 54) a «empalmes»: quedan solo los niveles que no están en riendas y antirrotor
-- (misma altura, al decímetro). Necesita la parte 54. Se puede correr más de una vez.
BEGIN;
UPDATE public.perfiles_medicion p
   SET datos = (p.datos - 'niveles_completa') || jsonb_build_object('empalmes', coalesce((
         SELECT jsonb_agg(c ORDER BY (c->>'altura')::numeric)
           FROM jsonb_array_elements(p.datos->'niveles_completa') c
          WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(p.datos->'niveles', '[]')) b
                             WHERE round((b->>'altura')::numeric, 1) = round((c->>'altura')::numeric, 1))), '[]'::jsonb)),
       modificado = now()
 WHERE p.tipo = 'mastil' AND p.datos ? 'niveles_completa';

SELECT nombre, jsonb_array_length(coalesce(datos->'niveles', '[]')) AS riendas_y_antirrotor,
       jsonb_array_length(coalesce(datos->'empalmes', '[]')) AS empalmes
  FROM public.perfiles_medicion WHERE tipo = 'mastil' ORDER BY nombre;
COMMIT;
