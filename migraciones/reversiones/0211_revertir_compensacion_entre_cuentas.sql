-- 0211_revertir_compensacion_entre_cuentas: deja la base como estaba con 0210. FRENA (55000) si hay filas en `compensacion_de_saldo` o asientos de clase COMPENSACION: son registros de lo que se compensó en la cuenta
-- de una parte, y no se descartan sin decisión del dueño (avisarle antes de correrla). Con datos, revertir es DESTRUCTIVO y no se hace.
-- Se corre a mano, revisado, en UNA sola transacción y con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas). El ejecutor de migraciones no la aplica.
-- Repetirla con la migración ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0211_revertir_compensacion_entre_cuentas.sql
--     COMMIT;
--
-- No usa CASCADE. El catálogo de clases es de solo inserción: su disparador se apaga solo para este DELETE y se vuelve a prender. Borra solo la fila de 0211 del registro `migracion` para poder volver a aplicarla.
DO $$
DECLARE
  v_filas bigint := 0;
  v_asientos bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.compensacion_de_saldo') IS NULL THEN
    RAISE EXCEPTION '0211 no está aplicada (compensacion_de_saldo no existe)' USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_filas FROM public.compensacion_de_saldo;
  IF v_filas > 0 THEN
    RAISE EXCEPTION 'hay compensaciones registradas (% filas): no se revierte sin decisión del dueño', v_filas USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_asientos FROM public.asiento_de_saldo WHERE clase = 'COMPENSACION';
  IF v_asientos > 0 THEN
    RAISE EXCEPTION 'hay % asientos de COMPENSACION: no se revierte; resolverlos a mano antes', v_asientos USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER IF EXISTS compensacion_no_se_deshace_suelta ON public.imputacion_de_saldo;
DROP FUNCTION IF EXISTS public.compensacion_no_se_deshace_suelta();
DROP TRIGGER IF EXISTS compensacion_se_anula_entera ON public.asiento_de_saldo;
DROP FUNCTION IF EXISTS public.compensacion_se_anula_entera();
DROP TRIGGER IF EXISTS compensacion_solo_insercion ON public.compensacion_de_saldo;
DROP TRIGGER IF EXISTS compensacion_sin_truncate ON public.compensacion_de_saldo;
DROP TABLE public.compensacion_de_saldo;
DROP FUNCTION IF EXISTS public.compensacion_validar();
ALTER TABLE public.clase_de_asiento DISABLE TRIGGER clase_de_asiento_solo_insercion;
DELETE FROM public.clase_de_asiento WHERE clase = 'COMPENSACION' AND sentido IN ('A_COBRAR', 'A_PAGAR');
ALTER TABLE public.clase_de_asiento ENABLE TRIGGER clase_de_asiento_solo_insercion;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0211_compensacion_entre_cuentas.sql';
  END IF;
END
$$;
