-- 0259_revertir_cobro_de_reserva: quita el vínculo de los cobros de seña con sus estadías. FRENA (55000) si la tabla tiene filas: es la prueba de qué estadía pagó cada ingreso y no se descarta
-- sin decisión del dueño (avisarle antes de correrla). Se corre en UNA sola transacción, con el dueño de la base (evade RLS). Repetirla avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0259_revertir_cobro_de_reserva.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de esta migración del registro `migracion` para poder volver a aplicarla.
DO $$
DECLARE
  v_cobros bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.cobro_de_reserva') IS NULL THEN
    RAISE EXCEPTION '0259 no está aplicada (cobro_de_reserva no existe)' USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_cobros FROM public.cobro_de_reserva;
  IF v_cobros > 0 THEN
    RAISE EXCEPTION 'hay datos (% cobros): no se revierte sin decisión del dueño', v_cobros USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER cobro_de_reserva_sin_borrado ON public.cobro_de_reserva;
DROP TRIGGER cobro_de_reserva_sin_truncate ON public.cobro_de_reserva;
DROP TABLE public.cobro_de_reserva;
DROP FUNCTION public.cobro_de_reserva_validar_alta();
DROP FUNCTION public.cobro_de_reserva_verificar_tope();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0259_cobro_de_reserva.sql';
  END IF;
END
$$;
