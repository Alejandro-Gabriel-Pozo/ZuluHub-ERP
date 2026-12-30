-- Reversión de 0274. FRENA si hay revisiones cargadas: son el registro de quién revisó qué.
DO $$
BEGIN
  IF to_regclass('public.revision_de_excepcion') IS NULL THEN
    RAISE EXCEPTION '0274 no está aplicada' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.revision_de_excepcion) THEN
    RAISE EXCEPTION 'hay revisiones cargadas: 0274 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP INDEX auditoria_empresa_para_revisar_ix;
DROP TABLE revision_de_excepcion;
DROP FUNCTION revision_de_excepcion_validar_alta();
DELETE FROM public.migracion WHERE nombre = '0274_revision_de_excepciones.sql';
