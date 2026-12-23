-- 0233_revertir_devolucion_cubierta_no_se_anula: quita la regla (disparador y función). No toca datos: después de revertirla se puede volver a anular una devolución cubierta por una nota vigente.
-- Se corre en UNA sola transacción, con el dueño de la base. Repetirla ya revertida avisa (55000) y no cambia nada. No usa CASCADE. Borra solo la fila de 0233 del registro `migracion` para poder volver a aplicarla.
--
--     BEGIN;
--     \i migraciones/reversiones/0233_revertir_devolucion_cubierta_no_se_anula.sql
--     COMMIT;
DO $$
BEGIN
  IF to_regprocedure('public.devolucion_cubierta_no_se_anula()') IS NULL THEN
    RAISE EXCEPTION '0233 no está aplicada (falta su función)' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER devolucion_3_cubierta ON public.devolucion_a_proveedor;
DROP FUNCTION public.devolucion_cubierta_no_se_anula();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0233_devolucion_cubierta_no_se_anula.sql';
  END IF;
END
$$;
