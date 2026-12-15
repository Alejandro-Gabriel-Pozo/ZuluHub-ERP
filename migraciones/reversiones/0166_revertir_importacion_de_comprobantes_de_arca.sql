-- 0166_revertir_importacion_de_comprobantes_de_arca: deshace 0166_importacion_de_comprobantes_de_arca (CVC-7b).
--
-- FRENA si ya hay un lote confirmado, un comprobante con alguna de las columnas nuevas con valor, o uno importado que las restricciones de 0156 y 0154 no admiten (un desglose que no suma el total, un pendiente con el desglose completo o una
-- nota de crédito sin factura): serían filas que la base vieja no acepta, y no se pierde su historia. Sin eso restituye `cvc_c_desglose_ck` (la de 0156) y `cvc_c_nota_ck` (la de 0154), saca las columnas y la tabla.
-- Este script NO lo aplica el ejecutor de migraciones: se corta a mano, revisado, en una sola transacción y con el rol dueño de la base (que evade RLS: si no, el conteo no ve nada).
--
--     BEGIN;
--     \i migraciones/reversiones/0166_revertir_importacion_de_comprobantes_de_arca.sql
--     COMMIT;
--
-- Se puede repetir sin que cambie nada. Va ANTES de la reversión de 0158. Solo borra su propia fila del registro `migracion`.

DO $$
DECLARE
  v_lotes bigint := 0;
  v_con_datos bigint := 0;
  v_incompatibles bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS): si no, el conteo de datos no ve nada' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.lote_de_importacion') IS NOT NULL THEN
    SELECT count(*) INTO v_lotes FROM public.lote_de_importacion;
    IF v_lotes > 0 THEN
      RAISE EXCEPTION 'hay % lotes de importación confirmados: no se revierte; avisar al dueño', v_lotes USING ERRCODE = '55000';
    END IF;
  END IF;
  IF to_regclass('public.comprobante_de_venta_cargado') IS NOT NULL AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'comprobante_de_venta_cargado' AND column_name = 'iva_calculado') THEN
    SELECT count(*) INTO v_con_datos FROM public.comprobante_de_venta_cargado
      WHERE otros_tributos IS NOT NULL OR iva_calculado IS NOT NULL OR diferencia_de_cierre IS NOT NULL OR diferencia_de_iva IS NOT NULL OR diferencia_con_arca
         OR reintegro IS NOT NULL OR receptor_tipo_documento IS NOT NULL;
    IF v_con_datos > 0 THEN
      RAISE EXCEPTION 'hay % comprobantes con datos de importación de ARCA: no se revierte; avisar al dueño', v_con_datos USING ERRCODE = '55000';
    END IF;
  END IF;
  IF to_regclass('public.comprobante_de_venta_cargado') IS NOT NULL THEN
    SELECT count(*) INTO v_incompatibles FROM public.comprobante_de_venta_cargado
      WHERE (origen = 'ARCA' AND (
               (neto_gravado IS NOT NULL AND estado = 'PENDIENTE_DE_COMPLETAR')
               OR (neto_gravado IS NOT NULL AND total <> neto_gravado + no_gravado + exento + iva)))
         OR (clase = 'NOTA_DE_CREDITO' AND factura_asociada_id IS NULL);
    IF v_incompatibles > 0 THEN
      RAISE EXCEPTION 'hay % comprobantes importados que las restricciones anteriores no admiten: no se revierte; avisar al dueño', v_incompatibles USING ERRCODE = '55000';
    END IF;
    ALTER TABLE public.comprobante_de_venta_cargado DROP CONSTRAINT IF EXISTS cvc_c_desglose_ck;
    ALTER TABLE public.comprobante_de_venta_cargado ADD CONSTRAINT cvc_c_desglose_ck CHECK (
      (estado IN ('PENDIENTE_DE_COMPLETAR', 'ANULADO') AND neto_gravado IS NULL AND no_gravado IS NULL AND exento IS NULL AND iva IS NULL)
      OR (estado <> 'PENDIENTE_DE_COMPLETAR' AND neto_gravado IS NOT NULL AND no_gravado IS NOT NULL AND exento IS NOT NULL AND iva IS NOT NULL AND total = neto_gravado + no_gravado + exento + iva));
    ALTER TABLE public.comprobante_de_venta_cargado DROP CONSTRAINT IF EXISTS cvc_c_nota_ck;
    ALTER TABLE public.comprobante_de_venta_cargado ADD CONSTRAINT cvc_c_nota_ck CHECK ((clase = 'NOTA_DE_CREDITO') <= (factura_asociada_id IS NOT NULL));
    ALTER TABLE public.comprobante_de_venta_cargado
      DROP CONSTRAINT IF EXISTS cvc_c_importado_ck, DROP CONSTRAINT IF EXISTS cvc_c_dif_cierre_forma_ck, DROP CONSTRAINT IF EXISTS cvc_c_dif_iva_forma_ck, DROP CONSTRAINT IF EXISTS cvc_c_reintegro_forma_ck, DROP CONSTRAINT IF EXISTS cvc_c_tipo_documento_forma_ck,
      DROP COLUMN IF EXISTS otros_tributos, DROP COLUMN IF EXISTS iva_calculado, DROP COLUMN IF EXISTS diferencia_de_cierre, DROP COLUMN IF EXISTS diferencia_de_iva,
      DROP COLUMN IF EXISTS diferencia_con_arca, DROP COLUMN IF EXISTS reintegro, DROP COLUMN IF EXISTS receptor_tipo_documento;
  END IF;
  IF to_regclass('public.importe_por_alicuota_de_venta_cargada') IS NOT NULL THEN
    ALTER TABLE public.importe_por_alicuota_de_venta_cargada DROP COLUMN IF EXISTS iva_calculado;
  END IF;
  DROP TABLE IF EXISTS public.lote_de_importacion;
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0166_importacion_de_comprobantes_de_arca.sql';
  END IF;
END
$$;
