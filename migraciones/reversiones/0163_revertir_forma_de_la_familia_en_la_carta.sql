-- 0163_revertir_forma_de_la_familia_en_la_carta: deshace 0163_forma_de_la_familia_en_la_carta (quita el CHECK, los permisos y la columna `forma_en_la_carta` de `familia_de_producto`).
--
-- NO se puede deshacer con formas elegidas: FRENA si alguna familia tiene una forma en la carta (borrarlas sería perder lo que eligió una persona). Hay que avisar al dueño antes.
-- Sin formas elegidas no se pierde nada. No toca ninguna otra columna ni tabla. Revertir junto con el código del selector: sin la columna, la lectura de la carta dejaría de andar.
--
-- Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola transacción y con el rol dueño de la base (que evade RLS, o el
-- conteo no vería nada):
--
--     BEGIN;
--     \i migraciones/reversiones/0163_revertir_forma_de_la_familia_en_la_carta.sql
--     COMMIT;
--
-- Solo borra su propia fila del registro `migracion`, para poder volver a aplicarla. Se puede repetir sin que cambie nada.

DO $$
DECLARE
  v_formas bigint := 0;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'la reversión se corre con el rol dueño de la base (sin él no se pueden contar las filas)' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = 'public' AND table_name = 'familia_de_producto' AND column_name = 'forma_en_la_carta') THEN
    EXECUTE 'SELECT count(*) FROM public.familia_de_producto WHERE forma_en_la_carta IS NOT NULL' INTO v_formas;
  END IF;
  IF v_formas > 0 THEN
    RAISE EXCEPTION 'hay % familias con una forma elegida en la carta: no se revierte 0163 sin avisar al dueño (se perdería lo que eligió una persona)', v_formas
      USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE familia_de_producto
  DROP CONSTRAINT IF EXISTS familia_forma_en_la_carta_ck,
  DROP COLUMN IF EXISTS forma_en_la_carta;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0163_forma_de_la_familia_en_la_carta.sql';
  END IF;
END
$$;
