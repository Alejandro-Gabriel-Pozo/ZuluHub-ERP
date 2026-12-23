-- 0237_revertir_tarifa_compartida: quita las tarifas compartidas; la base vuelve a como estaba antes de 0237.
-- FRENA (55000) si hay alguna tarifa compartida o vinculada: se perdería el vínculo y eso lo decide el dueño.
--     \i migraciones/reversiones/0237_revertir_tarifa_compartida.sql
-- No usa CASCADE. Borra solo la fila de 0237 del registro `migracion` para poder volver a aplicarla.

DO $$
DECLARE
  v_compartidas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.tarifa_compartida') IS NULL THEN
    RAISE EXCEPTION '0237 no está aplicada (tarifa_compartida no existe)' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.tarifa, public.tarifa_compartida IN ACCESS EXCLUSIVE MODE;
  SELECT count(*) INTO v_compartidas FROM public.tarifa_compartida;
  IF v_compartidas > 0 OR EXISTS (SELECT 1 FROM public.tarifa WHERE compartida_id IS NOT NULL) THEN
    RAISE EXCEPTION 'hay datos (% tarifas compartidas): no se revierte sin decisión del dueño', v_compartidas USING ERRCODE = '55000';
  END IF;

  DROP TRIGGER categoria_precios_compartidos ON public.categoria_de_recurso;
  DROP TRIGGER regla_vinculada ON public.regla_de_tarifa;
  DROP TRIGGER valor_vinculado ON public.valor_de_tarifa;
  DROP TRIGGER concepto_vinculado ON public.concepto_de_tarifa;
  DROP TRIGGER periodo_vinculado ON public.periodo_de_tarifa;
  DROP TRIGGER tarifa_vinculada ON public.tarifa;
  DROP INDEX public.tarifa_compartida_sucursal_uk;
  ALTER TABLE public.tarifa DROP CONSTRAINT tarifa_compartida_fkey;
  ALTER TABLE public.tarifa DROP COLUMN compartida_id;
  DROP TRIGGER tarifa_compartida_sin_borrado ON public.tarifa_compartida;
  DROP TRIGGER tarifa_compartida_sin_truncate ON public.tarifa_compartida;
  DROP TABLE public.tarifa_compartida;
  DROP FUNCTION public.categoria_precios_compartidos();
  DROP FUNCTION public.tarifa_vinculada_sin_partes_nuevas();
  DROP FUNCTION public.tarifa_vinculada_sin_edicion();
  DROP FUNCTION public.tarifa_compartida_validar_alta();
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0237_tarifa_compartida.sql';
  END IF;
END
$$;
