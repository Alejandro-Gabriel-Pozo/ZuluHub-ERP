-- 0480_revertir_superficie_sitio: vuelve `dominio` a sin SITIO. FRENA (55000) si hay algún dominio SITIO, también retirado. Se corre a mano, en UNA transacción, con un rol que evada RLS.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita un rol que evada RLS' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.dominio IN ACCESS EXCLUSIVE MODE;
  -- También los RETIRADOS: el CHECK anterior no los admite y los dominios no se borran.
  IF EXISTS (SELECT 1 FROM public.dominio WHERE superficie = 'SITIO') THEN
    RAISE EXCEPTION 'hay dominios SITIO: 0480 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
END
$$;
DROP INDEX IF EXISTS dominio_empresa_sitio_uk;
ALTER TABLE dominio
  DROP CONSTRAINT dominio_superficie_ck,
  ADD CONSTRAINT dominio_superficie_ck CHECK (superficie IN ('APP', 'CARTA', 'LANDING', 'CONSOLA')),
  DROP CONSTRAINT dominio_superficie_duenio_ck,
  ADD CONSTRAINT dominio_superficie_duenio_ck CHECK (duenio_empresa_id IS NULL OR superficie IN ('APP', 'CARTA'));
DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0480_superficie_sitio.sql';
  END IF;
END
$$;
