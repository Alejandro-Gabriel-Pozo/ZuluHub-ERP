-- 0118_revertir_cuentas_de_imagen_del_portal: deshace 0118 (la política que deja a la puerta pública del portal leer las cuentas de imagen ACTIVAS de la empresa de ese portal).
-- NO TOCA FILAS: solo quita la política. Revertir el código y la base juntos: con el código nuevo sin la política, la lectura pública del portal no ve cuentas y NO sirve imágenes (falla cerrado: el
-- portal se ve sin imagen ni fotos). Se puede repetir sin que cambie nada. No usa CASCADE. Borra la fila de 0118 del registro `migracion` para poder volver a aplicarla. SE CORRE ANTES que la reversión de 0078: la política mira `portal_de_empresa` y sin esta no se la puede quitar.
--
--     BEGIN;
--     \i migraciones/reversiones/0118_revertir_cuentas_de_imagen_del_portal.sql
--     COMMIT;

DROP POLICY IF EXISTS cuenta_de_imagen_publico_de_portal ON cuenta_de_imagen_declarada;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0118_cuentas_de_imagen_del_portal.sql';
  END IF;
END
$$;
