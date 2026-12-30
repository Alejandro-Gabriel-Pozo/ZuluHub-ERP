-- Reversión de 0313. FRENA si hay políticas cargadas: son la regla que rigió para reservas hechas.
DO $$
BEGIN
  IF to_regclass('public.politica_de_cancelacion') IS NULL THEN
    RAISE EXCEPTION '0313 no está aplicada' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.politica_de_cancelacion) THEN
    RAISE EXCEPTION 'hay políticas cargadas: 0313 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TABLE tramo_de_cancelacion;
DROP TABLE politica_de_cancelacion;
DROP FUNCTION tramo_de_cancelacion_validar_alta();
DROP FUNCTION politica_de_cancelacion_validar_alta();
DELETE FROM public.migracion WHERE nombre = '0313_politica_de_cancelacion.sql';
