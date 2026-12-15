-- 0188_revertir_condicion_de_venta: deshace la migración 0188_condicion_de_venta (la columna `condicion_de_venta` de `comprobante` con sus dos CHECK,
-- la función `condicion_de_venta_valida` y el privilegio de INSERT sobre la columna).
--
-- DESTRUCTIVA en lo único que agregó 0188: BORRA la condición de venta que eligió quien emitió cada comprobante, y eso NO SE RECUPERA (no se puede
-- recomputar: la eligió una persona). No toca ninguna otra columna ni fila. Hay que AVISAR AL DUEÑO antes de correrla si hay algún comprobante con
-- condición. Ojo con el código: el que emite sella la versión de representación 7 y manda la columna; sin ella falla, así que primero se baja ese
-- código (al que sella la 6). Los comprobantes ya sellados con 7 se reimprimen sin la línea de la condición.
--
-- Este script NO lo aplica el ejecutor de migraciones: se corre a mano, revisado, en una sola transacción y con el rol dueño de la base (que evade
-- RLS, o el conteo de abajo no vería nada):
--
--     BEGIN;
--     SET LOCAL pedernal.confirmar_reversion = 'SI';   -- solo si hay algún comprobante con condición
--     \i migraciones/reversiones/0188_revertir_condicion_de_venta.sql
--     COMMIT;
--
-- Deja el catálogo como estaba después de 0187. No usa CASCADE: si otro objeto depende de la columna, el DROP falla y no se pierde nada. Se puede
-- repetir sin que cambie nada.

DO $$
DECLARE
  v_comprobantes bigint := 0;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS): si no, el conteo de datos no ve nada'
      USING ERRCODE = '55000';
  END IF;

  -- Con la columna ya borrada (una repetición) no hay nada que contar.
  IF EXISTS (
    SELECT 1 FROM pg_attribute
     WHERE attrelid = 'public.comprobante'::regclass AND attname = 'condicion_de_venta' AND NOT attisdropped
  ) THEN
    EXECUTE 'SELECT count(*) FROM public.comprobante WHERE condicion_de_venta IS NOT NULL' INTO v_comprobantes;
  END IF;
  IF v_comprobantes > 0 AND coalesce(current_setting('pedernal.confirmar_reversion', true), '') <> 'SI' THEN
    RAISE EXCEPTION 'hay % comprobantes con condición de venta que esta reversión borraría (no se recupera): avisar al dueño y repetir con SET LOCAL pedernal.confirmar_reversion = ''SI''', v_comprobantes
      USING ERRCODE = '55000';
  END IF;
END
$$;

-- Los dos CHECK caen con la columna; el privilegio de columna también.
ALTER TABLE comprobante
  DROP COLUMN IF EXISTS condicion_de_venta;
DROP FUNCTION IF EXISTS condicion_de_venta_valida(text[]);

-- Sin esta fila, la migración figuraría aplicada y el ejecutor no volvería a correrla.
DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0188_condicion_de_venta.sql';
  END IF;
END
$$;
