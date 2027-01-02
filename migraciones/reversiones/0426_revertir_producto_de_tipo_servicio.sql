-- 0426_revertir_producto_de_tipo_servicio: vuelve a «solo BIEN» y quita los tres triggers. FRENA (55000) si hay algún producto SERVICIO. En UNA sola transacción, con el dueño de la base (evade RLS: sin eso no vería las
-- filas de las empresas).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regprocedure('public.producto_no_es_servicio()') IS NULL THEN
    RAISE EXCEPTION '0426 no está aplicada (producto_no_es_servicio no existe)' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.producto IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.producto WHERE tipo = 'SERVICIO') THEN
    RAISE EXCEPTION 'hay productos de tipo SERVICIO: 0426 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER articulo_de_stock_sin_servicio ON public.articulo_de_stock;
DROP TRIGGER componente_de_conjunto_sin_servicio ON public.componente_de_conjunto;
DROP TRIGGER candidato_de_componente_sin_servicio ON public.candidato_de_componente;
DROP FUNCTION public.producto_no_es_servicio();
ALTER TABLE public.producto DROP CONSTRAINT producto_servicio_clase_ck;
ALTER TABLE public.producto DROP CONSTRAINT producto_tipo_ck;
ALTER TABLE public.producto ADD CONSTRAINT producto_tipo_ck CHECK (tipo = 'BIEN');

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0426_producto_de_tipo_servicio.sql';
  END IF;
END
$$;
