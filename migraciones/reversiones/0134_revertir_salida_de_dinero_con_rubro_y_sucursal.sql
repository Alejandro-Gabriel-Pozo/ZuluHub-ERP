-- 0134_revertir_salida_de_dinero_con_rubro_y_sucursal: deshace 0134_salida_de_dinero_con_rubro_y_sucursal (saca de `movimiento_de_dinero` el rubro y la sucursal imputada de la salida, su disparador y sus restricciones).
--
-- NO se puede deshacer con salidas imputadas: FRENA (55000, sin confirmación que lo salte) si alguna fila tiene rubro o sucursal imputada. Borrar esas columnas sería perder a qué rubro y a qué sucursal se imputó cada gasto:
-- hay que AVISAR AL DUEÑO y decidir con respaldo, fuera de esta reversión. Sin filas imputadas no se pierde nada (todo lo anterior a 0134 queda igual).
--
-- Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola transacción y con el rol dueño de la base (que evade RLS, o el conteo no
-- vería nada):
--
--     BEGIN;
--     \i migraciones/reversiones/0134_revertir_salida_de_dinero_con_rubro_y_sucursal.sql
--     COMMIT;
--
-- Revertir el código y la base juntos. Se puede repetir sin que cambie nada. Solo borra su propia fila del registro `migracion`, para poder volver a aplicarla.

DO $$
DECLARE
  v_imputadas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión se corre con el rol dueño de la base (sin él no se pueden contar las salidas imputadas)' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'movimiento_de_dinero' AND column_name = 'rubro_id') THEN
    SELECT count(*) INTO v_imputadas FROM public.movimiento_de_dinero WHERE rubro_id IS NOT NULL OR sucursal_imputada_id IS NOT NULL;
  END IF;
  IF v_imputadas > 0 THEN
    RAISE EXCEPTION 'hay % salidas de dinero con rubro o sucursal imputada: no se revierte 0134 sin avisar al dueño (se perdería a qué rubro y sucursal se imputó cada gasto)', v_imputadas
      USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER IF EXISTS movimiento_de_dinero_rubro ON movimiento_de_dinero;
DROP FUNCTION IF EXISTS movimiento_de_dinero_rubro_activo();

ALTER TABLE IF EXISTS movimiento_de_dinero DROP CONSTRAINT IF EXISTS movimiento_de_dinero_rubro_obligatorio_ck;
ALTER TABLE IF EXISTS movimiento_de_dinero DROP CONSTRAINT IF EXISTS movimiento_de_dinero_rubro_admitido_ck;
ALTER TABLE IF EXISTS movimiento_de_dinero DROP CONSTRAINT IF EXISTS movimiento_de_dinero_imputacion_ck;
ALTER TABLE IF EXISTS movimiento_de_dinero DROP CONSTRAINT IF EXISTS movimiento_de_dinero_sucursal_imputada_fkey;
ALTER TABLE IF EXISTS movimiento_de_dinero DROP CONSTRAINT IF EXISTS movimiento_de_dinero_rubro_fkey;
ALTER TABLE IF EXISTS movimiento_de_dinero DROP COLUMN IF EXISTS sucursal_imputada_id;
ALTER TABLE IF EXISTS movimiento_de_dinero DROP COLUMN IF EXISTS rubro_id;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0134_salida_de_dinero_con_rubro_y_sucursal.sql';
  END IF;
END
$$;
