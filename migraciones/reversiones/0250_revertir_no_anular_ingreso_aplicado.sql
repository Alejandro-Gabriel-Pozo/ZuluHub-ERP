-- 0250_revertir_no_anular_ingreso_aplicado: quita la regla (disparador y función). No toca datos: después de revertirla la base vuelve a dejar anular un ingreso aplicado (el caso de uso lo sigue rechazando).
-- Se corre en UNA sola transacción, con el dueño de la base. Repetirla ya revertida avisa (55000) y no cambia nada. No usa CASCADE. Borra solo la fila de 0250 del registro `migracion` para poder volver a aplicarla.
--
--     BEGIN;
--     \i migraciones/reversiones/0250_revertir_no_anular_ingreso_aplicado.sql
--     COMMIT;
DO $$
BEGIN
  IF to_regprocedure('public.anulacion_de_ingreso_exigir_sin_aplicar()') IS NULL THEN
    RAISE EXCEPTION '0250 no está aplicada (falta su función)' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER IF EXISTS movimiento_caja_anulacion_sin_aplicar ON public.movimiento_caja;
DROP FUNCTION public.anulacion_de_ingreso_exigir_sin_aplicar();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0250_no_anular_ingreso_aplicado.sql';
  END IF;
END
$$;
