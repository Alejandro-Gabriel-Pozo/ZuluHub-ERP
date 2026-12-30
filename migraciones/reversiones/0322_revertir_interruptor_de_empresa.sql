-- Reversión de 0322. FRENA si alguna empresa ya encendió o apagó algo: es su decisión y el registro de quién la tomó.
DO $$
BEGIN
  IF to_regclass('public.interruptor_de_empresa') IS NULL THEN
    RAISE EXCEPTION '0322 no está aplicada' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.interruptor_de_empresa) THEN
    RAISE EXCEPTION 'hay cambios hechos por empresas: 0322 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TABLE interruptor_de_empresa;
DROP FUNCTION interruptor_de_empresa_validar_alta();
DELETE FROM public.migracion WHERE nombre = '0322_interruptor_de_empresa.sql';
