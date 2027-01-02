-- 0426_producto_de_tipo_servicio: un producto puede ser un SERVICIO (turnos; dueño 01/01/2027). Un servicio es siempre VENDIBLE, no lleva stock ni integra un combo. No toca ninguna fila.
--
--  * El tipo no cambia después del alta: ya lo impone `producto_validar` (`producto_identidad_inmutable`) y la aplicación no tiene permiso de escribirlo en un cambio. Por eso no hay carrera entre
--    «dar de alta el artículo de stock» y «pasar a servicio».
--  * Sin artículo de stock no hay saldo, movimientos, conteo ni producción (todo cuelga de su clave foránea). Sus recetas (los insumos que consume) sí se permiten.
--  * Reversión: `migraciones/reversiones/0426_revertir_producto_de_tipo_servicio.sql`. FRENA (55000) si hay algún producto SERVICIO.
DO $$
BEGIN
  IF to_regprocedure('public.producto_no_es_servicio()') IS NOT NULL THEN
    RAISE EXCEPTION '0426 ya está aplicada (producto_no_es_servicio existe)' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE public.producto DROP CONSTRAINT producto_tipo_ck;
ALTER TABLE public.producto ADD CONSTRAINT producto_tipo_ck CHECK (tipo IN ('BIEN', 'SERVICIO'));
ALTER TABLE public.producto ADD CONSTRAINT producto_servicio_clase_ck CHECK (tipo <> 'SERVICIO' OR clase_de_uso = 'VENDIBLE');

CREATE FUNCTION public.producto_no_es_servicio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.producto_id IS NOT NULL AND EXISTS (
       SELECT 1 FROM public.producto p WHERE p.id = NEW.producto_id AND p.empresa_id = NEW.empresa_id AND p.tipo = 'SERVICIO') THEN
    RAISE EXCEPTION 'un servicio no lleva stock ni integra un combo'
      USING ERRCODE = '23514', CONSTRAINT = TG_TABLE_NAME || '_sin_servicio_ck';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.producto_no_es_servicio() FROM PUBLIC;

CREATE TRIGGER articulo_de_stock_sin_servicio BEFORE INSERT OR UPDATE OF producto_id ON public.articulo_de_stock
  FOR EACH ROW EXECUTE FUNCTION public.producto_no_es_servicio();
CREATE TRIGGER componente_de_conjunto_sin_servicio BEFORE INSERT OR UPDATE OF producto_id ON public.componente_de_conjunto
  FOR EACH ROW EXECUTE FUNCTION public.producto_no_es_servicio();
CREATE TRIGGER candidato_de_componente_sin_servicio BEFORE INSERT OR UPDATE OF producto_id ON public.candidato_de_componente
  FOR EACH ROW EXECUTE FUNCTION public.producto_no_es_servicio();

DO $$
BEGIN
  IF (SELECT count(*) FROM pg_constraint WHERE conrelid = 'public.producto'::regclass AND convalidated
        AND conname IN ('producto_tipo_ck', 'producto_servicio_clase_ck')) <> 2
     OR (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgfoid = 'public.producto_no_es_servicio()'::regprocedure) <> 3
     OR position('SERVICIO' IN (SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = 'public.producto'::regclass AND conname = 'producto_tipo_ck')) = 0 THEN
    RAISE EXCEPTION '0426 no quedó como se esperaba' USING ERRCODE = '55000';
  END IF;
END
$$;
