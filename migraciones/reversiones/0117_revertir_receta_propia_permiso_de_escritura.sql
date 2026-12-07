-- 0117_revertir_receta_propia_permiso_de_escritura: la aplicación deja de poder escribir las columnas de la receta propia. No toca ninguna fila: las propias ya creadas quedan (la tabla es de solo
-- inserción) y siguen rigiendo; solo se cierra la puerta de crear nuevas. Se puede repetir sin que cambie nada. Borra la fila de 0117 del registro `migracion` para poder volver a aplicarla.
--
--     BEGIN;
--     \i migraciones/reversiones/0117_revertir_receta_propia_permiso_de_escritura.sql
--     COMMIT;
REVOKE INSERT (sucursal_id, origen_numero) ON public.composicion FROM pedernal_app;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0117_receta_propia_permiso_de_escritura.sql';
  END IF;
END
$$;
