-- 0334_revertir_dolares_y_periodo_del_gasto: deshace 0334_dolares_y_periodo_del_gasto.
--
-- NO se puede deshacer con datos guardados: FRENA (55000, sin confirmación que lo salte) si algún comprobante tiene la moneda original o el período del gasto. Hay que AVISAR AL DUEÑO antes. Se corre a mano,
-- revisado, en UNA transacción, con el rol dueño de la base:
--
--     BEGIN;
--     \i migraciones/reversiones/0334_revertir_dolares_y_periodo_del_gasto.sql
--     COMMIT;
--
-- Solo borra su propia fila del registro `migracion`. Se puede repetir sin que cambie nada.

DO $$
DECLARE
  v_guardados bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión se corre con el rol dueño de la base (sin él no se pueden contar las filas)' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'comprobante_de_proveedor' AND column_name = 'moneda_original') THEN
    EXECUTE 'SELECT count(*) FROM public.comprobante_de_proveedor WHERE moneda_original IS NOT NULL OR periodo_del_gasto IS NOT NULL' INTO v_guardados;
    IF v_guardados > 0 THEN
      RAISE EXCEPTION 'hay % comprobantes con la moneda original o el período del gasto: no se revierte 0334 sin avisar al dueño', v_guardados USING ERRCODE = '55000';
    END IF;
  END IF;
END
$$;

ALTER TABLE public.comprobante_de_proveedor
  DROP COLUMN IF EXISTS moneda_original, DROP COLUMN IF EXISTS total_original, DROP COLUMN IF EXISTS cotizacion, DROP COLUMN IF EXISTS periodo_del_gasto;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0334_dolares_y_periodo_del_gasto.sql';
  END IF;
END
$$;
