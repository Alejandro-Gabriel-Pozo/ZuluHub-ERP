-- Reversión de 0289. FRENA si alguna noche ya tiene el tipo vendido: es un dato de la venta y no se descarta sin decisión del dueño.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'renglon_pactado' AND column_name = 'tipo_vendido_id') THEN
    RAISE EXCEPTION '0289 no está aplicada' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.renglon_pactado WHERE tipo_vendido_id IS NOT NULL) THEN
    RAISE EXCEPTION 'hay noches con tipo vendido: no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE public.renglon_pactado DROP CONSTRAINT renglon_pactado_tipo_vendido_fkey;
ALTER TABLE public.renglon_pactado DROP COLUMN tipo_vendido_id;
DELETE FROM public.migracion WHERE nombre = '0289_tipo_vendido_en_la_noche.sql';
