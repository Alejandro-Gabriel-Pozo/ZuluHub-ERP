-- 0167_revertir_factura_t_tipos_de_comprobante: deshace 0167_factura_t_tipos_de_comprobante (PR-FIS-T, T1).
--
-- FRENA si ya hay un comprobante o una serie con alguno de los tipos nuevos ('FACTURA_T', 'NOTA_DEBITO_T', 'NOTA_CREDITO_T'): serían filas que los controles de antes no admiten. Sin eso restituye los dos controles como los dejaron 0006 y 0009.
-- Este script NO lo aplica el ejecutor de migraciones: se corta a mano, revisado, en una sola transacción y con el rol dueño de la base (que evade RLS: si no, el conteo no ve nada).
--
--     BEGIN;
--     \i migraciones/reversiones/0167_revertir_factura_t_tipos_de_comprobante.sql
--     COMMIT;
--
-- Se puede repetir sin que cambie nada. Solo borra su propia fila del registro `migracion`.

DO $$
DECLARE
  v_comprobantes bigint := 0;
  v_series bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS): si no, el conteo de datos no ve nada' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.comprobante') IS NOT NULL THEN
    SELECT count(*) INTO v_comprobantes FROM public.comprobante WHERE tipo_comprobante IN ('FACTURA_T', 'NOTA_DEBITO_T', 'NOTA_CREDITO_T');
    IF v_comprobantes > 0 THEN
      RAISE EXCEPTION 'hay % comprobantes con tipos de la factura T: no se revierte; avisar al dueño', v_comprobantes USING ERRCODE = '55000';
    END IF;
  END IF;
  IF to_regclass('public.serie_comprobante') IS NOT NULL THEN
    SELECT count(*) INTO v_series FROM public.serie_comprobante WHERE tipo_comprobante IN ('FACTURA_T', 'NOTA_DEBITO_T', 'NOTA_CREDITO_T');
    IF v_series > 0 THEN
      RAISE EXCEPTION 'hay % series con tipos de la factura T: no se revierte; avisar al dueño', v_series USING ERRCODE = '55000';
    END IF;
  END IF;
  IF to_regclass('public.comprobante') IS NOT NULL THEN
    ALTER TABLE public.comprobante DROP CONSTRAINT IF EXISTS comprobante_tipo_ck;
    ALTER TABLE public.comprobante ADD CONSTRAINT comprobante_tipo_ck CHECK (tipo_comprobante IN (
      'FACTURA_A', 'FACTURA_B', 'FACTURA_C', 'NOTA_DEBITO_A', 'NOTA_DEBITO_B', 'NOTA_DEBITO_C',
      'NOTA_CREDITO_A', 'NOTA_CREDITO_B', 'NOTA_CREDITO_C'));
  END IF;
  IF to_regclass('public.serie_comprobante') IS NOT NULL THEN
    ALTER TABLE public.serie_comprobante DROP CONSTRAINT IF EXISTS serie_tipo_ck;
    ALTER TABLE public.serie_comprobante ADD CONSTRAINT serie_tipo_ck CHECK (tipo_comprobante IN (
      'FACTURA_A', 'FACTURA_B', 'FACTURA_C', 'NOTA_DEBITO_A', 'NOTA_DEBITO_B', 'NOTA_DEBITO_C',
      'NOTA_CREDITO_A', 'NOTA_CREDITO_B', 'NOTA_CREDITO_C'));
  END IF;
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0167_factura_t_tipos_de_comprobante.sql';
  END IF;
END
$$;
