-- 0249_revertir_cuenta_cerrada_sin_consumo: deshace 0249_cuenta_cerrada_sin_consumo (quita la tabla y sus dos funciones).
-- FRENA (55000) si hay filas en `cuenta_cerrada_sin_consumo`: son el registro de lo que se dejó de cobrar (quién, cuánto y por qué) y no se descarta sin decisión del dueño.
-- Necesita el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas).
--
-- Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola transacción y con el rol dueño de la base:
--
--     BEGIN;
--     \i migraciones/reversiones/0249_revertir_cuenta_cerrada_sin_consumo.sql
--     COMMIT;
--
-- Solo borra su propia fila del registro `migracion`, para poder volver a aplicarla. Se puede repetir sin que cambie nada.
-- Es UN SOLO bloque a propósito: si el freno salta, nada de lo que sigue puede correr, ni siquiera sin transacción (psql sin BEGIN sigue con la sentencia siguiente).
DO $$
DECLARE
  v_filas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.cuenta_cerrada_sin_consumo') IS NOT NULL THEN
    LOCK TABLE public.cuenta_cerrada_sin_consumo IN ACCESS EXCLUSIVE MODE;
    SELECT count(*) INTO v_filas FROM public.cuenta_cerrada_sin_consumo;
    IF v_filas > 0 THEN
      RAISE EXCEPTION 'hay cuentas cerradas sin consumo (% filas): no se revierte sin decisión del dueño', v_filas USING ERRCODE = '55000';
    END IF;
  END IF;

  DROP TABLE IF EXISTS public.cuenta_cerrada_sin_consumo;
  DROP FUNCTION IF EXISTS public.cuenta_cerrada_sin_consumo_al_insertar();
  DROP FUNCTION IF EXISTS public.cuenta_cerrada_sin_consumo_quedo_anulada();

  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0249_cuenta_cerrada_sin_consumo.sql';
  END IF;
END
$$;
