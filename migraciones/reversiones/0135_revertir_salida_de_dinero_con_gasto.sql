-- 0135_revertir_salida_de_dinero_con_gasto: deshace 0135_salida_de_dinero_con_gasto (borra las tablas de la marca «Esa salida ya tiene factura» y sus funciones).
--
-- NO se puede deshacer con marcas guardadas: FRENA (55000, sin confirmación que lo salte) si hay alguna: borrarlas devolvería esas salidas al informe de gasto sin dejar rastro de quién las marcó, cuándo y por qué.
-- Hay que AVISAR AL DUEÑO antes. Si no hay marcas (ni anulaciones), no se pierde nada.
--
-- Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola transacción y con el rol dueño de la base (que evade RLS, o el conteo no
-- vería nada):
--
--     BEGIN;
--     \i migraciones/reversiones/0135_revertir_salida_de_dinero_con_gasto.sql
--     COMMIT;
--
-- Solo borra su propia fila del registro `migracion`, para poder volver a aplicarla. Se puede repetir sin que cambie nada.

DO $$
DECLARE
  v_marcas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión se corre con el rol dueño de la base (sin él no se pueden contar las marcas)' USING ERRCODE = '42501';
  END IF;
  IF to_regclass('public.salida_de_dinero_con_gasto') IS NOT NULL THEN
    SELECT count(*) INTO v_marcas FROM public.salida_de_dinero_con_gasto;
    IF v_marcas > 0 THEN
      RAISE EXCEPTION 'hay % registros de marcas de salidas de dinero: no se revierte 0135 sin avisar al dueño (se perdería quién marcó cada salida y las devolvería al informe)', v_marcas
        USING ERRCODE = '55000';
    END IF;
  END IF;
END
$$;

DROP TABLE IF EXISTS salida_marcada;
DROP TABLE IF EXISTS salida_de_dinero_con_gasto;
DROP FUNCTION IF EXISTS salida_de_dinero_con_gasto_mantener();
DROP FUNCTION IF EXISTS salida_de_dinero_con_gasto_validar();
DROP FUNCTION IF EXISTS salida_marcada_guardia();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0135_salida_de_dinero_con_gasto.sql';
  END IF;
END
$$;
