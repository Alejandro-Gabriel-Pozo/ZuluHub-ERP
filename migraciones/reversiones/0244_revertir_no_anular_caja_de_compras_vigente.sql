-- 0244_revertir_no_anular_caja_de_compras_vigente: quita la regla (disparador y función). No toca datos: después de revertirla solo el servidor impide anular en Caja un pago o un reintegro vigentes.
-- Se corre en UNA sola transacción, con el dueño de la base. Repetirla ya revertida avisa (55000) y no cambia nada. No usa CASCADE. Borra solo la fila de 0244 del registro `migracion` para poder volver a aplicarla.
--
--     BEGIN;
--     \i migraciones/reversiones/0244_revertir_no_anular_caja_de_compras_vigente.sql
--     COMMIT;
DO $$
BEGIN
  IF to_regprocedure('public.anulacion_de_caja_exigir_compra_anulada()') IS NULL THEN
    RAISE EXCEPTION '0244 no está aplicada (falta su función)' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER IF EXISTS movimiento_caja_anulacion_de_compras ON public.movimiento_caja;
DROP FUNCTION public.anulacion_de_caja_exigir_compra_anulada();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0244_no_anular_caja_de_compras_vigente.sql';
  END IF;
END
$$;
