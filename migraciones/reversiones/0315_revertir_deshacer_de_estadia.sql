-- Reversión de 0315. FRENA si se deshizo algo: borrar el registro sería perder quién y cuándo.
DO $$
BEGIN
  IF to_regclass('public.deshacer_de_estadia') IS NULL THEN
    RAISE EXCEPTION '0315 no está aplicada' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.deshacer_de_estadia) THEN
    RAISE EXCEPTION 'hay cambios deshechos registrados: 0315 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER estadia_deshacer ON estadia;
DROP TRIGGER estadia_cambio ON estadia;
CREATE TRIGGER estadia_cambio BEFORE UPDATE ON estadia FOR EACH ROW EXECUTE FUNCTION estadia_validar_cambio();
DROP FUNCTION estadia_validar_deshacer();
DROP TABLE deshacer_de_estadia;
DROP FUNCTION deshacer_de_estadia_validar_alta();
DROP FUNCTION deshacer_de_estadia_verificar_efecto();
DELETE FROM public.migracion WHERE nombre = '0315_deshacer_de_estadia.sql';
