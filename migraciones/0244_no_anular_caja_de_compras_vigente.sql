-- 0244_no_anular_caja_de_compras_vigente: el movimiento de caja de un pago o de un reintegro de proveedor solo se anula si en la MISMA transacción quedó anulada la operación de Compras (DEC-CAJ-146).
-- Previene: la plata que vuelve o sale de la caja con el pago o el reintegro todavía vigentes. Hasta acá lo impedía solo el servidor.
-- El movimiento se reconoce por su clave («egreso_pago_a_proveedor_<pago>», «ingreso_reintegro_de_proveedor_<reintegro>»), que está en la fila y no cambia. La caja fuerte ya la cuida 0215.
-- ADITIVA: una función y un disparador; no toca datos ni filas existentes (las anulaciones ya hechas quedan como están: rige solo para las nuevas).
-- DIFERIDO al confirmar: Compras anula el movimiento y la operación en la misma transacción; se mira cómo queda al final.
-- Reversión: migraciones/reversiones/0244_revertir_no_anular_caja_de_compras_vigente.sql
DO $$
BEGIN
  IF to_regclass('public.pago_a_proveedor') IS NULL OR to_regclass('public.reintegro_de_proveedor') IS NULL THEN
    RAISE EXCEPTION '0244 necesita los pagos y los reintegros de proveedor aplicados antes' USING ERRCODE = '55000';
  END IF;
  IF to_regprocedure('public.anulacion_de_caja_exigir_compra_anulada()') IS NOT NULL THEN
    RAISE EXCEPTION '0244 ya está aplicada' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE FUNCTION anulacion_de_caja_exigir_compra_anulada() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_clave text;
BEGIN
  SELECT m.clave_idempotencia INTO v_clave
    FROM public.movimiento_caja m WHERE m.empresa_id = NEW.empresa_id AND m.id = NEW.anula_a;
  IF starts_with(v_clave, 'egreso_pago_a_proveedor_')
     AND NOT EXISTS (SELECT 1 FROM public.pago_a_proveedor p
                      WHERE p.empresa_id = NEW.empresa_id AND p.anula_a::text = substr(v_clave, length('egreso_pago_a_proveedor_') + 1)) THEN
    RAISE EXCEPTION 'el egreso es de un pago a proveedor vigente: se anula el pago desde Compras'
      USING ERRCODE = '23514', CONSTRAINT = 'movimiento_caja_anulacion_de_pago_vigente';
  END IF;
  IF starts_with(v_clave, 'ingreso_reintegro_de_proveedor_')
     AND NOT EXISTS (SELECT 1 FROM public.reintegro_de_proveedor r
                      WHERE r.empresa_id = NEW.empresa_id AND r.anula_a::text = substr(v_clave, length('ingreso_reintegro_de_proveedor_') + 1)) THEN
    RAISE EXCEPTION 'el ingreso es de un reintegro vigente: se anula el reintegro desde Compras'
      USING ERRCODE = '23514', CONSTRAINT = 'movimiento_caja_anulacion_de_reintegro_vigente';
  END IF;
  RETURN NULL;
END
$$;

CREATE CONSTRAINT TRIGGER movimiento_caja_anulacion_de_compras AFTER INSERT ON movimiento_caja
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.clase = 'ANULACION') EXECUTE FUNCTION anulacion_de_caja_exigir_compra_anulada();
