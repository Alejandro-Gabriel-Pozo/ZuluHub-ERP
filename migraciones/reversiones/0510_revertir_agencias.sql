-- 0510_revertir_agencias: quita las tablas de 0510_agencias. FRENA (55000) si tienen filas: no se descartan sin decisión del dueño. Una sola transacción, con un rol que evada RLS. Sin CASCADE.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.agencia') IS NULL THEN
    RAISE EXCEPTION '0510_agencias no está aplicada (agencia no existe)' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.agencia IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.agencia) THEN
    RAISE EXCEPTION 'hay filas en agencia: 0510_agencias no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TABLE public.agencia;
DROP FUNCTION public.agencia_validar();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0510_agencias.sql';
  END IF;
END
$$;
