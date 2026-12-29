-- 0342_anular_con_producto_oculto: anular devuelve el stock aunque el producto esté oculto (DEC-STK-035).
-- Decisión del dueño, 29/12/2026 (vía Padre), punto 57: «Anular y avisar. El stock vuelve al producto oculto y ofrece volver a mostrarlo. Reemplaza lo del 13/11.»
--
-- Qué cambia: la restricción `renglon_producto_oculto` (0049) deja pasar los renglones de una ANULACIÓN. Todo lo demás sigue igual: un oculto no recibe entradas, recepciones,
-- producción, transferencias entrantes ni ajustes positivos, y no se cuenta. `clase = 'ANULACION'` es exactamente «tiene `anula_a`» (`movimiento_de_stock_anulacion_ck`), y
-- cada movimiento se anula una sola vez (`movimiento_de_stock_anula_a_uk`): la puerta no sirve para sumar existencia a un oculto por otro camino.
--
-- ADITIVA: solo reemplaza el cuerpo de una función; no toca tablas, filas ni permisos. Reversión: `migraciones/reversiones/0342_revertir_anular_con_producto_oculto.sql`.
-- DEPENDE de 0049 (se comprueba al empezar).

DO $$
BEGIN
  IF to_regprocedure('public.renglon_validar_producto_oculto()') IS NULL THEN
    RAISE EXCEPTION 'anular con producto oculto requiere 0049_producto_oculto_en_stock aplicada antes' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION renglon_validar_producto_oculto() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_existencia numeric;
BEGIN
  IF NEW.cantidad > 0 AND public.producto_oculto_en_el_deposito(NEW.empresa_id, NEW.articulo_id, NEW.deposito_id)
     AND NOT EXISTS (SELECT 1 FROM public.movimiento_de_stock m
                      WHERE m.id = NEW.movimiento_id AND m.empresa_id = NEW.empresa_id AND m.clase = 'ANULACION') THEN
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
