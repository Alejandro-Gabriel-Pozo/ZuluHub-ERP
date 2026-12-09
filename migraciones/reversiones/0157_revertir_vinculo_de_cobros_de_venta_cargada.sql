-- 0157_revertir_vinculo_de_cobros_de_venta_cargada: deshace 0157_vinculo_de_cobros_de_venta_cargada (CVC-4a).
--
-- FRENA si hay filas en `vinculo_de_cobro_de_venta_cargada` (vigentes o no: son historia) o un comprobante REGISTRADO sin medio ni «a cuenta» (su medio se deriva de cobros que se perderían). Sin eso, quita las funciones, los disparadores y la tabla y
-- restituye `cvc_c_medio_pendiente_ck` como la dejó 0154. Este script NO lo aplica el ejecutor de migraciones: se corre a mano, revisado, en una sola transacción y con el rol dueño de la base (que evada RLS):
--
--     BEGIN;
--     \i migraciones/reversiones/0157_revertir_vinculo_de_cobros_de_venta_cargada.sql
--     COMMIT;
--
-- Se puede repetir sin que cambie nada. Va ANTES de la reversión de 0156 y de la de 0154. Solo borra su propia fila del registro `migracion`.

DO $$
DECLARE
  v_vinculos bigint := 0;
  v_derivados bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS): si no, el conteo de datos no ve nada' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.vinculo_de_cobro_de_venta_cargada') IS NOT NULL THEN
    SELECT count(*) INTO v_vinculos FROM public.vinculo_de_cobro_de_venta_cargada;
    IF v_vinculos > 0 THEN
      RAISE EXCEPTION 'vinculo_de_cobro_de_venta_cargada tiene % filas: no se revierte; avisar al dueño', v_vinculos USING ERRCODE = '55000';
    END IF;
  END IF;
  IF to_regclass('public.comprobante_de_venta_cargado') IS NOT NULL THEN
    SELECT count(*) INTO v_derivados FROM public.comprobante_de_venta_cargado WHERE estado = 'REGISTRADO' AND medio_de_pago_id IS NULL AND NOT a_cuenta;
    IF v_derivados > 0 THEN
      RAISE EXCEPTION 'hay % comprobantes registrados sin medio ni «a cuenta» (su medio se deriva de cobros): no se revierte; avisar al dueño', v_derivados USING ERRCODE = '55000';
    END IF;
    DROP TRIGGER IF EXISTS comprobante_cargado_libera ON public.comprobante_de_venta_cargado;
    DROP TRIGGER IF EXISTS comprobante_cargado_cobros ON public.comprobante_de_venta_cargado;
    ALTER TABLE public.comprobante_de_venta_cargado DROP CONSTRAINT IF EXISTS cvc_c_medio_pendiente_ck;
    ALTER TABLE public.comprobante_de_venta_cargado ADD CONSTRAINT cvc_c_medio_pendiente_ck CHECK (
      (estado = 'PENDIENTE_DE_COMPLETAR') = (medio_de_pago_id IS NULL AND NOT a_cuenta) OR estado = 'ANULADO'
    );
  END IF;
  DROP TABLE IF EXISTS public.vinculo_de_cobro_de_venta_cargada;
  DROP FUNCTION IF EXISTS public.ventas_cargadas_vinculo_validar();
  DROP FUNCTION IF EXISTS public.ventas_cargadas_vinculo_transicion();
  DROP FUNCTION IF EXISTS public.ventas_cargadas_liberar_vinculos();
  DROP FUNCTION IF EXISTS public.ventas_cargadas_cobros_del_comprobante();
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0157_vinculo_de_cobros_de_venta_cargada.sql';
  END IF;
END
$$;
