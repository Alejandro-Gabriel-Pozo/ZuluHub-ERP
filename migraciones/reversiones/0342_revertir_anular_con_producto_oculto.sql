-- Reversión de 0342: vuelve la restricción de 0049 (una anulación que sume a un oculto se rechaza). No es destructiva. Correr con el código anterior.
CREATE OR REPLACE FUNCTION renglon_validar_producto_oculto() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_existencia numeric;
BEGIN
  IF NEW.cantidad > 0 AND public.producto_oculto_en_el_deposito(NEW.empresa_id, NEW.articulo_id, NEW.deposito_id) THEN
    SELECT coalesce((SELECT s.existencia FROM public.saldo_de_stock s
                      WHERE s.empresa_id = NEW.empresa_id AND s.deposito_id = NEW.deposito_id AND s.articulo_id = NEW.articulo_id), 0)
      INTO v_existencia;
    IF v_existencia + NEW.cantidad > 0 THEN
      RAISE EXCEPTION 'un producto oculto no recibe existencia: primero hay que volver a mostrarlo'
        USING ERRCODE = '23514', CONSTRAINT = 'renglon_producto_oculto';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION renglon_validar_producto_oculto() FROM PUBLIC;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0342_anular_con_producto_oculto.sql';
  END IF;
END
$$;
