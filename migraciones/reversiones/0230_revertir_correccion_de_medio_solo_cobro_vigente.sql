-- 0230_revertir_correccion_de_medio_solo_cobro_vigente: quita la regla (disparador y función). No toca datos: después de revertirla la base vuelve a dejar corregir el medio de un cobro sin efecto (el caso de uso lo sigue rechazando).
-- Se corre en UNA sola transacción, con el dueño de la base. Repetirla ya revertida avisa (55000) y no cambia nada. No usa CASCADE. Borra solo la fila de 0230 del registro `migracion` para poder volver a aplicarla.
--
--     BEGIN;
--     \i migraciones/reversiones/0230_revertir_correccion_de_medio_solo_cobro_vigente.sql
--     COMMIT;
DO $$
BEGIN
  IF to_regprocedure('public.correccion_de_medio_exigir_cobro_vigente()') IS NULL THEN
    RAISE EXCEPTION '0230 no está aplicada (falta su función)' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER IF EXISTS correccion_de_medio_cobro_vigente ON public.correccion_de_medio;
DROP FUNCTION public.correccion_de_medio_exigir_cobro_vigente();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0230_correccion_de_medio_solo_cobro_vigente.sql';
  END IF;
END
$$;
