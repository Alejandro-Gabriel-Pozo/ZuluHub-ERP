-- 0234_revertir_tipos_de_habitacion_de_empresa: quita la lista de tipos de habitación de la empresa y la asignación de los tipos de sucursal; la base vuelve a como estaba antes de 0234.
-- FRENA (55000) si hay algún tipo de la empresa o alguna asignación: se perderían datos y eso lo decide el dueño.
--     \i migraciones/reversiones/0234_revertir_tipos_de_habitacion_de_empresa.sql
-- No usa CASCADE. Borra solo la fila de 0234 del registro `migracion` para poder volver a aplicarla.

DO $$
DECLARE
  v_tipos bigint := 0;
  v_asignados bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.tipo_de_habitacion_de_empresa') IS NULL THEN
    RAISE EXCEPTION '0234 no está aplicada (tipo_de_habitacion_de_empresa no existe)' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.categoria_de_recurso, public.tipo_de_habitacion_de_empresa IN ACCESS EXCLUSIVE MODE;
  SELECT count(*) INTO v_tipos FROM public.tipo_de_habitacion_de_empresa;
  SELECT count(*) INTO v_asignados FROM public.categoria_de_recurso WHERE tipo_de_empresa_id IS NOT NULL;
  IF v_tipos > 0 OR v_asignados > 0 THEN
    RAISE EXCEPTION 'hay datos (% tipos de la empresa, % tipos de sucursal asignados): no se revierte sin decisión del dueño', v_tipos, v_asignados
      USING ERRCODE = '55000';
  END IF;

  DROP TRIGGER categoria_tipo_de_empresa ON public.categoria_de_recurso;
  DROP INDEX public.categoria_tipo_de_empresa_uk;
  ALTER TABLE public.categoria_de_recurso DROP CONSTRAINT categoria_tipo_de_empresa_fkey;
  ALTER TABLE public.categoria_de_recurso DROP COLUMN tipo_de_empresa_id;
  DROP TRIGGER tipo_empresa_sin_borrado ON public.tipo_de_habitacion_de_empresa;
  DROP TRIGGER tipo_empresa_sin_truncate ON public.tipo_de_habitacion_de_empresa;
  DROP TABLE public.tipo_de_habitacion_de_empresa;
  DROP FUNCTION public.categoria_validar_tipo_de_empresa();
  DROP FUNCTION public.tipo_empresa_validar_alta();
  DROP FUNCTION public.tipo_empresa_validar_cambio();
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0234_tipos_de_habitacion_de_empresa.sql';
  END IF;
END
$$;
