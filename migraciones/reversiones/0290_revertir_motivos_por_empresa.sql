-- 0290_revertir_motivos_por_empresa: deshace 0290_motivos_por_empresa (quita las dos tablas, el disparador de alta de empresas y sus funciones).
-- FRENA (55000) si alguna empresa cargó o cambió un motivo (algo distinto del «Otro» sembrado, o con versión mayor a 1): es configuración suya y no se descarta sin decisión del dueño.
-- Este script NO lo aplica el ejecutor de migraciones: se corre a mano, revisado, en una sola transacción y con un rol que evada RLS:
--
--     BEGIN;
--     \i migraciones/reversiones/0290_revertir_motivos_por_empresa.sql
--     COMMIT;
--
-- Solo borra su propia fila del registro `migracion`. Se puede repetir sin que cambie nada. Es UN SOLO bloque: si el freno salta, nada de lo que sigue corre.
DO $$
DECLARE
  v_filas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.motivo') IS NOT NULL THEN
    LOCK TABLE public.motivo IN ACCESS EXCLUSIVE MODE;
    SELECT count(*) INTO v_filas FROM public.motivo WHERE NOT fijo OR version > 1;
    IF v_filas > 0 THEN
      RAISE EXCEPTION 'hay motivos cargados o cambiados por las empresas (% filas): no se revierte sin decisión del dueño', v_filas USING ERRCODE = '55000';
    END IF;
  END IF;

  DROP TRIGGER IF EXISTS empresa_sembrar_motivos ON public.empresa;
  DROP TABLE IF EXISTS public.motivo;
  DROP TABLE IF EXISTS public.motivo_tipo;
  DROP FUNCTION IF EXISTS public.motivo_sembrar_otro();
  DROP FUNCTION IF EXISTS public.motivo_validar_cambio();
  DROP FUNCTION IF EXISTS public.motivo_validar_uso();
  DELETE FROM public.migracion WHERE nombre = '0290_motivos_por_empresa.sql';
END
$$;
