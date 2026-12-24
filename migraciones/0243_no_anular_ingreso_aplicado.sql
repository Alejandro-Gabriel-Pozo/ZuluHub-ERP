-- 0243_no_anular_ingreso_aplicado: un ingreso de dinero ya APLICADO no se anula sin deshacer antes la aplicación (DEC-CAJ-143; dueño, 23/12/2026). Aplicado = algún cobro del ingreso sigue vinculado a una
-- factura cargada, o el ingreso tiene un asiento vigente en la cuenta corriente. Hasta acá lo impedía solo el caso de uso.
-- ADITIVA: una función y un disparador; no toca datos ni filas existentes (las anulaciones ya hechas quedan como están: rige solo para las nuevas).
-- DIFERIDO al confirmar: anular una cobranza a cuenta anula el cobro y espeja el asiento en la MISMA transacción; se mira cómo queda al final.
-- Concurrencia: toma el mismo candado por origen que vincular un cobro (0216); quien anula ya tiene la sesión FOR UPDATE, que el vínculo pide antes que ese candado.
-- Reversión: migraciones/reversiones/0243_revertir_no_anular_ingreso_aplicado.sql
DO $$
BEGIN
  IF to_regprocedure('public.ventas_cargadas_disponible_del_cobro(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION '0243 necesita 0216 aplicada antes' USING ERRCODE = '55000';
  END IF;
  IF to_regprocedure('public.anulacion_de_ingreso_exigir_sin_aplicar()') IS NOT NULL THEN
    RAISE EXCEPTION '0243 ya está aplicada' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE FUNCTION anulacion_de_ingreso_exigir_sin_aplicar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_cobro record;
BEGIN
  SELECT c.origen_tipo, c.origen_id INTO v_cobro
    FROM public.cobro c WHERE c.empresa_id = NEW.empresa_id AND c.movimiento_id = NEW.anula_a;
  IF NOT FOUND OR v_cobro.origen_tipo <> 'caja.movimiento_de_dinero' THEN
    RETURN NULL;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('origen_de_cobro:' || NEW.empresa_id::text || ':' || v_cobro.origen_tipo || ':' || v_cobro.origen_id::text, 0));
  IF EXISTS (SELECT 1 FROM public.vinculo_de_cobro_de_venta_cargada v
              WHERE v.empresa_id = NEW.empresa_id AND v.cobro_id = NEW.anula_a AND v.vigente) THEN
    RAISE EXCEPTION 'el cobro está vinculado a una factura: primero se desvincula'
      USING ERRCODE = '23514', CONSTRAINT = 'movimiento_caja_anulacion_de_cobro_facturado';
  END IF;
  IF EXISTS (SELECT 1 FROM public.asiento_de_saldo a
              WHERE a.empresa_id = NEW.empresa_id AND a.origen_tipo = v_cobro.origen_tipo AND a.origen_id = v_cobro.origen_id AND a.anula_a IS NULL
                AND NOT EXISTS (SELECT 1 FROM public.asiento_de_saldo e WHERE e.empresa_id = a.empresa_id AND e.anula_a = a.id)) THEN
    RAISE EXCEPTION 'el ingreso está en la cuenta de un cliente: se anula desde Cuenta corriente'
      USING ERRCODE = '23514', CONSTRAINT = 'movimiento_caja_anulacion_de_ingreso_en_cuenta';
  END IF;
  RETURN NULL;
END
$$;

CREATE CONSTRAINT TRIGGER movimiento_caja_anulacion_sin_aplicar AFTER INSERT ON movimiento_caja
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.clase = 'ANULACION') EXECUTE FUNCTION anulacion_de_ingreso_exigir_sin_aplicar();
