-- 0156_revertir_anulacion_de_pendiente_de_venta_cargada: deshace 0156_anulacion_de_pendiente_de_venta_cargada (CVC-2c).
--
-- FRENA si hay un comprobante ANULADO con el desglose en NULL (un pendiente anulado): la restricción anterior no lo admite y no se inventa un desglose ni se borra su historia. Para volver atrás con esos datos hay que
-- decidir qué se hace con ellos (avisar al dueño); este script no lo hace solo.
-- Restituye `cvc_c_desglose_ck` como la dejó 0154 (NULL solo con PENDIENTE_DE_COMPLETAR) y la crea VALIDADA. Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano,
-- revisado, en una sola transacción y con el rol dueño de la base:
--
--     BEGIN;
--     \i migraciones/reversiones/0156_revertir_anulacion_de_pendiente_de_venta_cargada.sql
--     COMMIT;
--
-- Se puede repetir sin que cambie nada. Solo borra su propia fila del registro `migracion`. Va ANTES de la reversión de 0154.

DO $$
DECLARE
  v_anulados bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS): si no, el conteo de datos no ve nada' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.comprobante_de_venta_cargado') IS NOT NULL THEN
    SELECT count(*) INTO v_anulados FROM public.comprobante_de_venta_cargado
      WHERE estado = 'ANULADO' AND (neto_gravado IS NULL OR no_gravado IS NULL OR exento IS NULL OR iva IS NULL);
    IF v_anulados > 0 THEN
      RAISE EXCEPTION 'hay % comprobantes anulados sin desglose (pendientes anulados): no se revierte; avisar al dueño', v_anulados USING ERRCODE = '55000';
    END IF;
    ALTER TABLE public.comprobante_de_venta_cargado DROP CONSTRAINT IF EXISTS cvc_c_desglose_ck;
    ALTER TABLE public.comprobante_de_venta_cargado ADD CONSTRAINT cvc_c_desglose_ck CHECK (
      (estado = 'PENDIENTE_DE_COMPLETAR' AND neto_gravado IS NULL AND no_gravado IS NULL AND exento IS NULL AND iva IS NULL)
      OR (neto_gravado IS NOT NULL AND no_gravado IS NOT NULL AND exento IS NOT NULL AND iva IS NOT NULL AND total = neto_gravado + no_gravado + exento + iva)
    );
  END IF;
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0156_anulacion_de_pendiente_de_venta_cargada.sql';
  END IF;
END
$$;
