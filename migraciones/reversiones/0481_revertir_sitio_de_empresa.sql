-- 0481_revertir_sitio_de_empresa: quita la tabla y sus funciones. FRENA (55000) si hay sitios cargados. A mano, en UNA transacción, con un rol que evada RLS. Revertir antes 0482.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita un rol que evada RLS' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.sitio_de_empresa') IS NULL THEN
    RAISE EXCEPTION '0481 no está aplicada' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.sitio_de_empresa IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.sitio_de_empresa) THEN
    RAISE EXCEPTION 'hay sitios cargados: 0481 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
END
$$;
DROP TABLE public.sitio_de_empresa;
DROP FUNCTION public.sitio_de_empresa_validar();
DROP FUNCTION public.texto_de_parrafos_valido(text, integer);
DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0481_sitio_de_empresa.sql';
  END IF;
END
$$;
