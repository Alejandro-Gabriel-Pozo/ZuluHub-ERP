-- 0158_revertir_tiques_y_factura_t_de_venta_cargada: deshace 0158_tiques_y_factura_t_de_venta_cargada (CVC-0a).
--
-- FRENA si ya hay un comprobante de venta cargado o un número inicial con alguno de los tipos nuevos ('TIQUE_FACTURA_A', 'TIQUE', 'FACTURA_T') o de la clase 'TIQUE' (serían filas que los controles de 0154 no admiten). Sin eso restituye los
-- cinco controles como los dejó 0154. Este script NO lo aplica el ejecutor de migraciones: se corta a mano, revisado, en una sola transacción y con el rol dueño de la base (que evade RLS: si no, el conteo no ve nada).
--
--     BEGIN;
--     \i migraciones/reversiones/0158_revertir_tiques_y_factura_t_de_venta_cargada.sql
--     COMMIT;
--
-- Se puede repetir sin que cambie nada. Va ANTES de la reversión de 0157. Solo borra su propia fila del registro `migracion`.

DO $$
DECLARE
  v_comprobantes bigint := 0;
  v_iniciales bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS): si no, el conteo de datos no ve nada' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.comprobante_de_venta_cargado') IS NOT NULL THEN
    SELECT count(*) INTO v_comprobantes FROM public.comprobante_de_venta_cargado WHERE tipo IN ('TIQUE_FACTURA_A', 'TIQUE', 'FACTURA_T') OR clase = 'TIQUE';
    IF v_comprobantes > 0 THEN
      RAISE EXCEPTION 'hay % comprobantes con tipos de tique o factura T: no se revierte; avisar al dueño', v_comprobantes USING ERRCODE = '55000';
    END IF;
  END IF;
  IF to_regclass('public.numero_inicial_de_punto_externo') IS NOT NULL THEN
    SELECT count(*) INTO v_iniciales FROM public.numero_inicial_de_punto_externo WHERE tipo IN ('TIQUE_FACTURA_A', 'TIQUE', 'FACTURA_T');
    IF v_iniciales > 0 THEN
      RAISE EXCEPTION 'hay % números iniciales con tipos de tique o factura T: no se revierte; avisar al dueño', v_iniciales USING ERRCODE = '55000';
    END IF;
    ALTER TABLE public.numero_inicial_de_punto_externo DROP CONSTRAINT IF EXISTS nipe_tipo_ck;
    ALTER TABLE public.numero_inicial_de_punto_externo ADD CONSTRAINT nipe_tipo_ck CHECK (tipo IN ('FACTURA_A', 'FACTURA_B', 'FACTURA_C', 'NOTA_DEBITO_A', 'NOTA_DEBITO_B',
      'NOTA_DEBITO_C', 'NOTA_CREDITO_A', 'NOTA_CREDITO_B', 'NOTA_CREDITO_C'));
  END IF;
  IF to_regclass('public.comprobante_de_venta_cargado') IS NOT NULL THEN
    ALTER TABLE public.comprobante_de_venta_cargado DROP CONSTRAINT IF EXISTS cvc_c_clase_ck;
    ALTER TABLE public.comprobante_de_venta_cargado ADD CONSTRAINT cvc_c_clase_ck CHECK (clase IN ('FACTURA', 'NOTA_DE_DEBITO', 'NOTA_DE_CREDITO'));
    ALTER TABLE public.comprobante_de_venta_cargado DROP CONSTRAINT IF EXISTS cvc_c_tipo_ck;
    ALTER TABLE public.comprobante_de_venta_cargado ADD CONSTRAINT cvc_c_tipo_ck CHECK (tipo IN ('FACTURA_A', 'FACTURA_B', 'FACTURA_C', 'NOTA_DEBITO_A', 'NOTA_DEBITO_B',
      'NOTA_DEBITO_C', 'NOTA_CREDITO_A', 'NOTA_CREDITO_B', 'NOTA_CREDITO_C'));
    ALTER TABLE public.comprobante_de_venta_cargado DROP CONSTRAINT IF EXISTS cvc_c_clase_tipo_ck;
    ALTER TABLE public.comprobante_de_venta_cargado ADD CONSTRAINT cvc_c_clase_tipo_ck CHECK ((clase = 'FACTURA' AND tipo LIKE 'FACTURA\_%') OR (clase = 'NOTA_DE_DEBITO' AND tipo LIKE 'NOTA\_DEBITO\_%')
      OR (clase = 'NOTA_DE_CREDITO' AND tipo LIKE 'NOTA\_CREDITO\_%'));
    ALTER TABLE public.comprobante_de_venta_cargado DROP CONSTRAINT IF EXISTS cvc_c_factura_sin_asociada_ck;
    ALTER TABLE public.comprobante_de_venta_cargado ADD CONSTRAINT cvc_c_factura_sin_asociada_ck CHECK (clase <> 'FACTURA' OR factura_asociada_id IS NULL);
  END IF;
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0158_tiques_y_factura_t_de_venta_cargada.sql';
  END IF;
END
$$;
