-- 0169_revertir_familia_con_mayor_precio_primero: deshace 0169_familia_con_mayor_precio_primero (quita los permisos y la columna `mayor_precio_primero` de `familia_de_producto`).
--
-- NO se puede deshacer con familias que lo tengan encendido: FRENA si alguna lo tiene (borrar la columna sería perder lo que eligió una persona). Hay que avisar al dueño antes.
-- Sin ninguna encendida no se pierde nada. No toca ninguna otra columna ni tabla. Revertir junto con el código del orden: sin la columna, la lectura de la carta y del POS dejaría de andar.
--
-- Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola transacción y con el rol dueño de la base (que evade RLS, o el
-- conteo no vería nada):
--
--     BEGIN;
--     \i migraciones/reversiones/0169_revertir_familia_con_mayor_precio_primero.sql
--     COMMIT;
--
-- Solo borra su propia fila del registro `migracion`, para poder volver a aplicarla. Se puede repetir sin que cambie nada.

DO $$
DECLARE
  v_encendidas bigint := 0;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'la reversión se corre con el rol dueño de la base (sin él no se pueden contar las filas)' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = 'public' AND table_name = 'familia_de_producto' AND column_name = 'mayor_precio_primero') THEN
    EXECUTE 'SELECT count(*) FROM public.familia_de_producto WHERE mayor_precio_primero' INTO v_encendidas;
  END IF;
  IF v_encendidas > 0 THEN
    RAISE EXCEPTION 'hay % familias con «Mayor precio primero» encendido: no se revierte 0169 sin avisar al dueño (se perdería lo que eligió una persona)', v_encendidas
      USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE familia_de_producto
  DROP COLUMN IF EXISTS mayor_precio_primero;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0169_familia_con_mayor_precio_primero.sql';
  END IF;
END
$$;
