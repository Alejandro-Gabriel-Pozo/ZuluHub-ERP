-- 0248_cuenta_dividida_sin_platos: una cuenta hija ABIERTA de una mesa dividida no queda sin ningún plato vigente (dueño, 24/12/2026, hoja 7, punto 1 B; DEC-SAL-023). Una hija vacía no se cobra ni se libera y la mesa queda trabada.
--
-- QUÉ HACE (solo agrega: una función y un disparador de restricción; no toca ninguna fila ni ninguna restricción):
--  `cuenta_hija_sin_platos` (CONSTRAINT TRIGGER diferido, AFTER UPDATE OF estado ON linea_cuenta, solo cuando una línea pasa de VIGENTE a ANULADA): al confirmar la transacción, toma la fila de la cuenta FOR UPDATE y, si es una hija
--  (`ancla_tipo = 'salon.parte'`) ABIERTA sin ninguna línea VIGENTE, rechaza (`cuenta_hija_sin_platos`). Vale para todos los caminos (anular un ítem enviado, quitar sin enviar, ventas) y aun para el dueño de la base.
--  Diferido: anular una parte de un ítem anula la línea y crea otra con lo que queda en la misma transacción. Una cuenta que en la misma transacción se ANULA entera queda permitida.
--  Dos anulaciones de los dos últimos platos a la vez: la fila de la cuenta las pone en fila (con SERIALIZABLE, además, una aborta y se repite) y la segunda ya no ve platos.
--
-- Las hijas que hoy ya estén vacías no se tocan (el disparador mira solo lo nuevo).

CREATE FUNCTION cuenta_hija_sin_platos() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_ancla text;
  v_estado text;
BEGIN
  SELECT c.ancla_tipo, c.estado INTO v_ancla, v_estado
    FROM cuenta_consumo c
   WHERE c.id = NEW.cuenta_id AND c.empresa_id = NEW.empresa_id
     FOR UPDATE;
  IF v_ancla = 'salon.parte' AND v_estado = 'ABIERTA' AND NOT EXISTS (
    SELECT 1 FROM linea_cuenta l
     WHERE l.cuenta_id = NEW.cuenta_id AND l.empresa_id = NEW.empresa_id AND l.estado = 'VIGENTE'
  ) THEN
    RAISE EXCEPTION 'una cuenta dividida abierta no puede quedar sin platos'
      USING ERRCODE = '23514', CONSTRAINT = 'cuenta_hija_sin_platos';
  END IF;
  RETURN NULL;
END
$$;

CREATE CONSTRAINT TRIGGER cuenta_hija_sin_platos AFTER UPDATE OF estado ON linea_cuenta
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  WHEN (OLD.estado = 'VIGENTE' AND NEW.estado = 'ANULADA')
  EXECUTE FUNCTION cuenta_hija_sin_platos();
