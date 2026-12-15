-- 0159_revertir_nombre_en_la_familia: deshace 0159_nombre_en_la_familia (borra la política, el índice, los CHECK y las dos columnas de `miembro_de_familia`).
--
-- NO se puede deshacer con nombres cargados: FRENA si algún miembro (vigente o quitado) tiene un nombre dentro de la familia (borrarlos sería perder lo que escribió una persona). Hay que avisar al dueño antes.
-- Sin nombres cargados no se pierde nada. No toca ninguna otra columna ni tabla.
--
-- Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola transacción y con el rol dueño de la base (que evade RLS, o el
-- conteo no vería nada):
--
--     BEGIN;
--     \i migraciones/reversiones/0159_revertir_nombre_en_la_familia.sql
--     COMMIT;
--
-- Solo borra su propia fila del registro `migracion`, para poder volver a aplicarla. Se puede repetir sin que cambie nada.

DO $$
DECLARE
  v_nombres bigint := 0;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'la reversión se corre con el rol dueño de la base (sin él no se pueden contar las filas)' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = 'public' AND table_name = 'miembro_de_familia' AND column_name = 'nombre_en_familia') THEN
    EXECUTE 'SELECT count(*) FROM public.miembro_de_familia WHERE nombre_en_familia IS NOT NULL' INTO v_nombres;
  END IF;
  IF v_nombres > 0 THEN
    RAISE EXCEPTION 'hay % miembros de familia con nombre dentro de la familia: no se revierte 0159 sin avisar al dueño (se perderían nombres escritos por una persona)', v_nombres
      USING ERRCODE = '55000';
  END IF;
END
$$;

DROP POLICY IF EXISTS miembro_de_familia_app_renombrar ON miembro_de_familia;
DROP INDEX IF EXISTS miembro_nombre_en_familia_uk;
ALTER TABLE miembro_de_familia
  DROP CONSTRAINT IF EXISTS miembro_nombre_en_familia_clave_ck,
  DROP CONSTRAINT IF EXISTS miembro_nombre_en_familia_ck,
  DROP COLUMN IF EXISTS nombre_en_familia_clave,
  DROP COLUMN IF EXISTS nombre_en_familia;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0159_nombre_en_la_familia.sql';
  END IF;
END
$$;
