-- 0215_revertir_caja_fuerte: deshace 0215. FRENA (55000) si hay filas en `movimiento_de_caja_fuerte`: son movimientos de dinero (y sus patas en la caja) y no se descartan sin decisión del dueño.
-- Con filas, revertir es DESTRUCTIVO y no se hace. Las cajas fuertes sin movimientos se pierden (no tienen dinero). Quita también SOLO la fila de 0215 del registro `migracion`, para poder volver a aplicar.
-- Se corre a mano, revisada, en UNA sola transacción y con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas). Repetirla con la migración revertida avisa (55000).
--
--     BEGIN;
--     \i migraciones/reversiones/0215_revertir_caja_fuerte.sql
--     COMMIT;
DO $$
DECLARE
  v_filas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.movimiento_de_caja_fuerte') IS NULL THEN
    RAISE EXCEPTION '0215 no está aplicada (movimiento_de_caja_fuerte no existe)' USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_filas FROM public.movimiento_de_caja_fuerte;
  IF v_filas > 0 THEN
    RAISE EXCEPTION 'hay movimientos de caja fuerte (% filas): no se revierte sin decisión del dueño', v_filas USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER IF EXISTS movimiento_caja_par_de_caja_fuerte ON public.movimiento_caja;
DROP FUNCTION IF EXISTS public.movimiento_caja_par_de_caja_fuerte();
DROP TABLE public.movimiento_de_caja_fuerte;
DROP TABLE public.caja_fuerte;
DROP FUNCTION IF EXISTS public.movimiento_de_caja_fuerte_validar_alta();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0215_caja_fuerte.sql';
  END IF;
END
$$;
