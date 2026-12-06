-- 0145_revertir_conciliacion_de_tanda: deshace 0145_conciliacion_de_tanda (borra la tabla y su función).
--
-- NO se puede deshacer con filas guardadas: FRENA si hay alguna (borrarlas sería perder las respuestas de conteo de cada tanda, con quién y cuándo). Hay que avisar al dueño antes. Los ajustes de stock que esas conciliaciones
-- dejaron en el libro NO se tocan acá (el libro no se borra: quedarían sin su conciliación de origen). Sin filas no se pierde nada.
--
-- Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola transacción y con el rol dueño de la base (que evade RLS, o el conteo no
-- vería nada):
--
--     BEGIN;
--     \i migraciones/reversiones/0145_revertir_conciliacion_de_tanda.sql
--     COMMIT;
--
-- Solo borra su propia fila del registro `migracion`, para poder volver a aplicarla. Se puede repetir sin que cambie nada.

DO $$
DECLARE
  v_filas bigint := 0;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'la reversión se corre con el rol dueño de la base (sin él no se pueden contar las filas)' USING ERRCODE = '42501';
  END IF;
  IF to_regclass('public.conciliacion_de_tanda') IS NOT NULL THEN
    v_filas := (SELECT count(*) FROM public.conciliacion_de_tanda);
  END IF;
  IF v_filas > 0 THEN
    RAISE EXCEPTION 'hay % conciliaciones de tanda guardadas: no se revierte 0145 sin avisar al dueño (se perderían respuestas de conteo)', v_filas
      USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TABLE IF EXISTS conciliacion_de_tanda;
DROP FUNCTION IF EXISTS conciliacion_de_tanda_validar();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0145_conciliacion_de_tanda.sql';
  END IF;
END
$$;
