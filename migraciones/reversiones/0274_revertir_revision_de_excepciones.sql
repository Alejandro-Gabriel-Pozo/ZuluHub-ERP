-- 0274_revertir_revision_de_excepciones: deshace 0274_revision_de_excepciones (quita la tabla, su función y el índice parcial).
-- FRENA (55000) si hay filas en `revision_de_excepcion`: son el registro de quién revisó qué y no se descarta sin decisión del dueño.
-- Necesita el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas).
--
-- Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola transacción y con el rol dueño de la base:
--
--     BEGIN;
--     \i migraciones/reversiones/0274_revertir_revision_de_excepciones.sql
--     COMMIT;
--
-- Solo borra su propia fila del registro `migracion`, para poder volver a aplicarla. Se puede repetir sin que cambie nada.
-- Es UN SOLO bloque a propósito: si el freno salta, nada de lo que sigue puede correr, ni siquiera sin transacción (psql sin BEGIN sigue con la sentencia siguiente).
-- El bloqueo exclusivo va ANTES de mirar: nadie puede marcar entre el conteo y el borrado de la tabla.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.revision_de_excepcion') IS NOT NULL THEN
    LOCK TABLE public.revision_de_excepcion IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM public.revision_de_excepcion) THEN
      RAISE EXCEPTION 'hay revisiones cargadas: 0274 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
    END IF;
  END IF;

  DROP INDEX IF EXISTS public.auditoria_empresa_para_revisar_ix;
  DROP TABLE IF EXISTS public.revision_de_excepcion;
  DROP FUNCTION IF EXISTS public.revision_de_excepcion_validar_alta();

  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0274_revision_de_excepciones.sql';
  END IF;
END
$$;
