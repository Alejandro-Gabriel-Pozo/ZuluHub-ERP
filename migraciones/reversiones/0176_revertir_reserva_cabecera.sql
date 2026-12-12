-- 0176_revertir_reserva_cabecera: quita la cabecera de reserva (`reserva`, `contador_de_reserva` y `estadia.reserva_id`); las estadías siguen como con 0173 y 0175.
-- FRENA (55000) si hay alguna reserva o alguna estadía con `reserva_id`: son el rastro de qué habitaciones se vendieron juntas y su número, y no se descartan sin decisión del dueño (avisarle antes de
-- correrla). Se corre en UNA sola transacción, con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas y la reversión pasaría con datos). Repetirla con la migración
-- ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0176_revertir_reserva_cabecera.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de 0176 del registro `migracion` para poder volver a aplicarla.
DO $$
DECLARE
  v_reservas bigint := 0;
  v_estadias bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.reserva') IS NULL THEN
    RAISE EXCEPTION '0176 no está aplicada (reserva no existe)' USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_reservas FROM public.reserva;
  SELECT count(*) INTO v_estadias FROM public.estadia WHERE reserva_id IS NOT NULL;
  IF v_reservas > 0 OR v_estadias > 0 THEN
    RAISE EXCEPTION 'hay datos (% reservas, % estadías con reserva): no se revierte sin decisión del dueño', v_reservas, v_estadias
      USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER IF EXISTS reserva_con_estadias ON public.reserva;
DROP TRIGGER IF EXISTS contador_de_reserva_al_dia ON public.contador_de_reserva;
DROP TRIGGER IF EXISTS reserva_contador_al_dia ON public.reserva;

REVOKE INSERT (reserva_id) ON public.estadia FROM pedernal_app;
DROP INDEX public.estadia_reserva_idx;
ALTER TABLE public.estadia DROP CONSTRAINT estadia_reserva_fkey;
ALTER TABLE public.estadia DROP COLUMN reserva_id;

DROP TRIGGER IF EXISTS reserva_sin_borrado ON public.reserva;
DROP TRIGGER IF EXISTS reserva_sin_truncate ON public.reserva;
DROP TABLE public.reserva;
DROP TRIGGER IF EXISTS contador_de_reserva_sin_borrado ON public.contador_de_reserva;
DROP TRIGGER IF EXISTS contador_de_reserva_sin_truncate ON public.contador_de_reserva;
DROP TABLE public.contador_de_reserva;
DROP FUNCTION IF EXISTS public.reserva_validar_alta();
DROP FUNCTION IF EXISTS public.reserva_verificar_contador();
DROP FUNCTION IF EXISTS public.reserva_verificar_estadias();
DROP FUNCTION IF EXISTS public.contador_de_reserva_validar();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0176_reserva_cabecera.sql';
  END IF;
END
$$;
