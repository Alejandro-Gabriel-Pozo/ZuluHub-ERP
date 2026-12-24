-- 0225_revertir_referencia_de_presupuesto: quita las órdenes de compra y expedientes registrados en presupuestos; la base vuelve a como estaba antes.
-- FRENA (55000) si hay alguna fila: son respaldos que mandó el cliente; no se descartan sin decisión del dueño. Los archivos del almacén no se tocan.
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS). Repetirla ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0225_revertir_referencia_de_presupuesto.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de esta migración del registro `migracion`.
DO $$
DECLARE
  v_filas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.referencia_de_presupuesto') IS NULL THEN
    RAISE EXCEPTION '0225 no está aplicada' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.referencia_de_presupuesto IN ACCESS EXCLUSIVE MODE;
  SELECT count(*) INTO v_filas FROM public.referencia_de_presupuesto;
  IF v_filas > 0 THEN
    RAISE EXCEPTION 'hay % registros de orden de compra o expediente: no se revierte sin decisión del dueño', v_filas USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TABLE public.referencia_de_presupuesto;
DROP FUNCTION public.referencia_de_presupuesto_validar_alta();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0225_referencia_de_presupuesto.sql';
  END IF;
END
$$;
