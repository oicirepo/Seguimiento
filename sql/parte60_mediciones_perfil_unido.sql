-- Parte 60: mediciones que quedaron apuntando a un perfil «completo» que ya se unió a su mástil (parte 54).
-- Puede pasar si una medición se guardó con la versión vieja de la web abierta. Se puede correr más de una vez.
UPDATE public.mediciones m
   SET datos = m.datos || jsonb_build_object('perfil_id', b.id::text, 'perfil_nombre', b.nombre, 'version', 'completa')
  FROM public.perfiles_medicion b
 WHERE m.datos ? 'perfil_id'
   AND NOT EXISTS (SELECT 1 FROM public.perfiles_medicion p WHERE p.id::text = m.datos->>'perfil_id')
   AND m.datos->>'perfil_nombre' ~* '\s+completo$'
   AND b.nombre = regexp_replace(m.datos->>'perfil_nombre', '\s+completo$', '', 'i');

-- Para revisar: mediciones con un perfil que no existe (tendría que dar 0 filas)
SELECT m.id, m.tipo, m.datos->>'perfil_nombre' AS perfil
  FROM public.mediciones m
 WHERE m.datos ? 'perfil_id' AND NOT EXISTS (SELECT 1 FROM public.perfiles_medicion p WHERE p.id::text = m.datos->>'perfil_id');
