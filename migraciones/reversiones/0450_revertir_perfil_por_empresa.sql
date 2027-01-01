-- Reversión de 0450. FRENA si hay algún perfil cargado o asignado: se perdería cómo se ve cada empresa. Se puede repetir.
-- Todo en UN bloque: se bloquea ANTES de contar, así un alta en curso termina primero (y se ve) o espera y ya no entra.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.perfil_de_rubro') IS NOT NULL THEN
    LOCK TABLE public.perfil_de_rubro, public.perfil_de_empresa IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM public.perfil_de_rubro) OR EXISTS (SELECT 1 FROM public.perfil_de_empresa) THEN
      RAISE EXCEPTION 'hay perfiles cargados: 0450 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
    END IF;
    DROP TABLE public.perfil_de_empresa, public.perfil_de_rubro;
  END IF;
  DROP FUNCTION IF EXISTS public.perfil_de_rubro_validar_alta(), public.perfil_de_empresa_validar_alta();
  IF to_regclass('public.migracion') IS NULL THEN
    RAISE EXCEPTION '0450: falta public.migracion, no se puede borrar su renglón' USING ERRCODE = '55000';
  END IF;
  DELETE FROM public.migracion WHERE nombre = '0450_perfil_por_empresa.sql';
END
$$;
