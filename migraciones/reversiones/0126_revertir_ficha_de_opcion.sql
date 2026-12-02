-- 0126_revertir_ficha_de_opcion: deshace 0126_ficha_de_opcion: saca el vínculo `opcion.ficha_id` (con su clave foránea, su índice y su disparador) y borra `ficha_de_opcion` (con su función, sus
-- disparadores, sus políticas y la lectura del rol público).
--
-- DESTRUCTIVA si hay datos: BORRA las fichas escritas (los textos que el cliente lee) y los vínculos de las opciones con ellas. Las opciones, sus precios y su consumo NO se tocan. Hay que
-- AVISAR AL DUEÑO antes de correrla si hay alguna ficha o vínculo. El código del catálogo que lee estas tablas falla sin ellas: conviene bajarlo primero.
--
-- Este script NO lo aplica el ejecutor de migraciones: se corre a mano, revisado, en una sola transacción y con el rol dueño de la base (que evade RLS, o el conteo no vería nada):
--
--     BEGIN;
--     SET LOCAL pedernal.confirmar_reversion = 'SI';   -- solo si hay alguna ficha o vínculo
--     \i migraciones/reversiones/0126_revertir_ficha_de_opcion.sql
--     COMMIT;
--
-- No usa CASCADE. Solo borra su propia fila del registro `migracion`. Se puede repetir sin que cambie nada.

DO $$
DECLARE
  v_fichas bigint := 0;
  v_vinculos bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS): si no, el conteo de datos no ve nada'
      USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.ficha_de_opcion') IS NOT NULL THEN
    SELECT count(*) INTO v_fichas FROM public.ficha_de_opcion;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'opcion' AND column_name = 'ficha_id') THEN
    EXECUTE 'SELECT count(*) FROM public.opcion WHERE ficha_id IS NOT NULL' INTO v_vinculos;
  END IF;
  IF v_fichas + v_vinculos > 0 AND coalesce(current_setting('pedernal.confirmar_reversion', true), '') <> 'SI' THEN
    RAISE EXCEPTION 'hay % fichas y % opciones vinculadas que esta reversión borraría: avisar al dueño y repetir con SET LOCAL pedernal.confirmar_reversion = ''SI''', v_fichas, v_vinculos
      USING ERRCODE = '55000';
  END IF;
END
$$;

-- DROP TABLE no dispara los disparadores de borrado: se sacan junto con cada objeto. Primero lo que apunta a la ficha.
DROP TRIGGER IF EXISTS opcion_ficha_coincide_alta ON opcion;
DROP TRIGGER IF EXISTS opcion_ficha_coincide_cambio ON opcion;
DROP INDEX IF EXISTS opcion_ficha_ix;
ALTER TABLE opcion DROP CONSTRAINT IF EXISTS opcion_ficha_fkey;
ALTER TABLE opcion DROP COLUMN IF EXISTS ficha_id;
DROP TABLE IF EXISTS ficha_de_opcion;
DROP FUNCTION IF EXISTS opcion_ficha_coincide();
DROP FUNCTION IF EXISTS ficha_de_opcion_validar();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0126_ficha_de_opcion.sql';
  END IF;
END
$$;
