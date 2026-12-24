-- 0244_no_anular_caja_de_compras_vigente: no se confirma la anulación en caja de un pago o de un reintegro de proveedor que siga VIGENTE: la operación se anula en la MISMA transacción (DEC-CAJ-146).
-- Previene: la plata que vuelve o sale de la caja con el pago o el reintegro todavía vigentes. Hasta acá lo impedía solo el servidor.
-- El movimiento se reconoce por su clave («egreso_pago_a_proveedor_<pago>», «ingreso_reintegro_de_proveedor_<reintegro>»), que está en la fila y no cambia. El pago puede ser de una factura
-- (`pago_de_comprobante`, se anula con su estado) o a cuenta (`pago_a_proveedor`, se anula con un espejo). La caja fuerte ya la cuida 0215.
-- ADITIVA: una función y un disparador; no toca datos ni filas existentes (las anulaciones ya hechas quedan como están: rige solo para las nuevas).
-- DIFERIDO al confirmar: Compras anula el movimiento y la operación en la misma transacción; se mira cómo queda al final.
-- Reversión: migraciones/reversiones/0244_revertir_no_anular_caja_de_compras_vigente.sql
DO $$
BEGIN
  IF to_regclass('public.pago_a_proveedor') IS NULL OR to_regclass('public.pago_de_comprobante') IS NULL OR to_regclass('public.reintegro_de_proveedor') IS NULL THEN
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
  v_id text;
BEGIN
  SELECT m.clave_idempotencia INTO v_clave
    FROM public.movimiento_caja m WHERE m.empresa_id = NEW.empresa_id AND m.id = NEW.anula_a;
  IF starts_with(v_clave, 'egreso_pago_a_proveedor_') THEN
    v_id := substr(v_clave, length('egreso_pago_a_proveedor_') + 1);
    IF EXISTS (SELECT 1 FROM public.pago_de_comprobante p WHERE p.empresa_id = NEW.empresa_id AND p.id::text = v_id AND p.estado = 'VIGENTE')
       OR EXISTS (SELECT 1 FROM public.pago_a_proveedor p
                   WHERE p.empresa_id = NEW.empresa_id AND p.id::text = v_id AND p.anula_a IS NULL
                     AND NOT EXISTS (SELECT 1 FROM public.pago_a_proveedor e WHERE e.empresa_id = p.empresa_id AND e.anula_a = p.id)) THEN
      RAISE EXCEPTION 'el egreso es de un pago a proveedor vigente: se anula el pago desde Compras'
        USING ERRCODE = '23514', CONSTRAINT = 'movimiento_caja_anulacion_de_pago_vigente';
    END IF;
  END IF;
  IF starts_with(v_clave, 'ingreso_reintegro_de_proveedor_') THEN
    v_id := substr(v_clave, length('ingreso_reintegro_de_proveedor_') + 1);
    IF EXISTS (SELECT 1 FROM public.reintegro_de_proveedor r
                WHERE r.empresa_id = NEW.empresa_id AND r.id::text = v_id AND r.anula_a IS NULL
                  AND NOT EXISTS (SELECT 1 FROM public.reintegro_de_proveedor e WHERE e.empresa_id = r.empresa_id AND e.anula_a = r.id)) THEN
      RAISE EXCEPTION 'el ingreso es de un reintegro vigente: se anula el reintegro desde Compras'
        USING ERRCODE = '23514', CONSTRAINT = 'movimiento_caja_anulacion_de_reintegro_vigente';
    END IF;
  END IF;
  RETURN NULL;
END
$$;

CREATE CONSTRAINT TRIGGER movimiento_caja_anulacion_de_compras AFTER INSERT ON movimiento_caja
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.clase = 'ANULACION') EXECUTE FUNCTION anulacion_de_caja_exigir_compra_anulada();
