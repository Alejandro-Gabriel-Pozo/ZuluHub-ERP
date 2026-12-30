-- Reversión de 0322. FRENA si alguna empresa ya encendió o apagó algo: es su decisión y el registro de quién la tomó. Se puede repetir.
-- Todo en UN bloque: la tabla se bloquea ANTES de contar, así un cambio que se está guardando termina primero (y se ve) o espera y ya no entra.
DO $$
BEGIN
  IF to_regclass('public.interruptor_de_empresa') IS NOT NULL THEN
    LOCK TABLE public.interruptor_de_empresa IN ACCESS EXCLUSIVE MODE;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
      RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
    END IF;
    IF EXISTS (SELECT 1 FROM public.interruptor_de_empresa) THEN
      RAISE EXCEPTION 'hay cambios hechos por empresas: 0322 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
    END IF;
    DROP TABLE public.interruptor_de_empresa;
  END IF;
  DROP FUNCTION IF EXISTS public.interruptor_de_empresa_validar_alta();
  IF to_regclass('public.migracion') IS NULL THEN
    RAISE EXCEPTION '0322: falta public.migracion, no se puede borrar su renglón' USING ERRCODE = '55000';
  END IF;
  DELETE FROM public.migracion WHERE nombre = '0322_interruptor_de_empresa.sql';
END
$$;
