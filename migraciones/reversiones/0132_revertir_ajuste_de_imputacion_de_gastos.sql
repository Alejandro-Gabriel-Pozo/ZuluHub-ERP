-- 0132_revertir_ajuste_de_imputacion_de_gastos: deshace 0132_ajuste_de_imputacion_de_gastos (borra las tablas de ajustes y sus funciones).
--
-- NO se puede deshacer con ajustes guardados: FRENA si hay alguno (borrarlos sería perder la historia de quién corrigió qué reparto, cuándo y por qué). Hay que avisar al dueño antes: la imputación vigente de esos gastos
-- volvería a ser la original. Si no hay ajustes, no se pierde nada.
--
-- Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola transacción y con el rol dueño de la base (que evade RLS, o el conteo no
-- vería nada):
--
--     BEGIN;
--     \i migraciones/reversiones/0132_revertir_ajuste_de_imputacion_de_gastos.sql
--     COMMIT;
--
-- Solo borra su propia fila del registro `migracion`, para poder volver a aplicarla. Se puede repetir sin que cambie nada.

DO $$
DECLARE
  v_ajustes bigint := 0;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'la reversión se corre con el rol dueño de la base (sin él no se pueden contar los ajustes)' USING ERRCODE = '42501';
  END IF;
  IF to_regclass('public.ajuste_de_imputacion') IS NOT NULL THEN
    SELECT count(*) INTO v_ajustes FROM public.ajuste_de_imputacion;
    IF v_ajustes > 0 THEN
      RAISE EXCEPTION 'hay % ajustes de imputación guardados: no se revierte 0132 sin avisar al dueño (se perdería quién corrigió qué reparto)', v_ajustes
        USING ERRCODE = '55000';
    END IF;
  END IF;
END
$$;

DROP TABLE IF EXISTS imputacion_de_ajuste;
DROP TABLE IF EXISTS ajuste_de_imputacion;
DROP FUNCTION IF EXISTS imputacion_de_ajuste_en_la_transaccion_del_ajuste();
DROP FUNCTION IF EXISTS ajuste_de_imputacion_suma_cien();
DROP FUNCTION IF EXISTS ajuste_de_imputacion_valido();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0132_ajuste_de_imputacion_de_gastos.sql';
  END IF;
END
$$;
