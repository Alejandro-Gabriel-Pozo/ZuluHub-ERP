-- 0276_cargo_de_factura_de_estadia_a_cuenta: la factura de una ESTADÍA a una empresa del directorio, a cuenta corriente, deja su deuda como la factura hecha a mano (dueño, 29/12/2026: «La empresa paga a
-- cuenta corriente», «Sí, antes de migrar»). Y la deuda es lo que no se cobró, no siempre el total (dueño, 29/12/2026, texto literal relatado por el orquestador a las 15:27 UTC, todavía sin acta: «Varias
-- condiciones de venta: NO. Suma deuda por lo que no se cobró: total menos cobrado. Si no hay cobros registrados, pregunta cuánto queda a cuenta corriente.»).
-- ADITIVA: no rellena ni cambia filas.
--  1. `comprobante.importe_a_cuenta`: lo que va a la cuenta cuando es menos que el total; NULL = el total. Lo fija quien emite y no se modifica (no está en las columnas que un UPDATE puede cambiar).
--  2. `factura_cargada_validar` (0209): acepta también las de origen ESTADIA, exige la condición «cuenta corriente» y el importe que va a la cuenta.
--  3. `nota_aplicada_factura_validar` (0210): las notas no devuelven a la cuenta más que lo que la factura cargó.
-- Reversión: `migraciones/reversiones/0276_revertir_cargo_de_factura_de_estadia_a_cuenta.sql` (frena si ya se usó).
-- DEPENDE de 0188, 0209 y 0210.

DO $$
BEGIN
  IF to_regclass('public.factura_cargada_a_cuenta') IS NULL OR to_regprocedure('public.nota_aplicada_factura_validar()') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'comprobante' AND column_name = 'condicion_de_venta') THEN
    RAISE EXCEPTION '0276 necesita 0188, 0209 y 0210 aplicadas antes' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE comprobante
  ADD COLUMN importe_a_cuenta numeric(18,2),
  ADD CONSTRAINT comprobante_importe_a_cuenta_ck CHECK (
    importe_a_cuenta IS NULL OR (importe_a_cuenta > 0 AND importe_a_cuenta <= total AND receptor_parte_id IS NOT NULL
      AND coalesce('CUENTA_CORRIENTE' = ANY (condicion_de_venta), false)));
GRANT INSERT (importe_a_cuenta) ON comprobante TO pedernal_app;

ALTER TABLE factura_cargada_a_cuenta
  DROP CONSTRAINT factura_cargada_motivo_ck,
  ADD CONSTRAINT factura_cargada_motivo_ck CHECK (motivo_sin_efecto IS NULL OR motivo_sin_efecto IN ('ORIGEN_NO_MANUAL', 'SIN_CLIENTE', 'SIN_CUENTA_CORRIENTE'));

CREATE OR REPLACE FUNCTION factura_cargada_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_factura record;
  v_asiento record;
BEGIN
  IF NEW.cargada_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la factura la carga a la cuenta la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'factura_cargada_persona_del_contexto';
  END IF;
  SELECT c.clase, c.estado, c.origen_tipo, c.total, c.moneda, c.receptor_parte_id, c.creado_por, c.condicion_de_venta, c.importe_a_cuenta INTO v_factura
    FROM public.comprobante c WHERE c.id = NEW.comprobante_id AND c.empresa_id = NEW.empresa_id;
  IF NOT FOUND OR v_factura.clase IS DISTINCT FROM 'FACTURA' THEN
    RAISE EXCEPTION 'solo una factura se carga a la cuenta del cliente'
      USING ERRCODE = '23514', CONSTRAINT = 'factura_cargada_solo_facturas';
  END IF;
  IF NEW.cargada_por IS DISTINCT FROM v_factura.creado_por THEN
    RAISE EXCEPTION 'la factura la carga a la cuenta quien la emitió'
      USING ERRCODE = '23514', CONSTRAINT = 'factura_cargada_emisor';
  END IF;
  IF NEW.resultado = 'SIN_EFECTO' THEN
    -- Solo condiciones que no cambian: el origen y el receptor de un comprobante no se modifican. Otro motivo lo rechaza el CHECK de la tabla.
    IF (NEW.motivo_sin_efecto = 'ORIGEN_NO_MANUAL' AND v_factura.origen_tipo IN ('MANUAL', 'ESTADIA'))
       OR (NEW.motivo_sin_efecto = 'SIN_CLIENTE' AND v_factura.receptor_parte_id IS NOT NULL)
       OR (NEW.motivo_sin_efecto = 'SIN_CUENTA_CORRIENTE' AND coalesce('CUENTA_CORRIENTE' = ANY (v_factura.condicion_de_venta), false)) THEN
      RAISE EXCEPTION 'la marca sin efecto solo vale si la condición que dice el motivo no puede cambiar'
        USING ERRCODE = '23514', CONSTRAINT = 'factura_cargada_motivo_permanente';
    END IF;
    RETURN NEW;
  END IF;
  IF v_factura.moneda IS DISTINCT FROM 'ARS' OR v_factura.estado IS DISTINCT FROM 'AUTORIZADO' OR v_factura.origen_tipo NOT IN ('MANUAL', 'ESTADIA') OR v_factura.receptor_parte_id IS NULL
     OR NOT coalesce('CUENTA_CORRIENTE' = ANY (v_factura.condicion_de_venta), false) OR coalesce(v_factura.importe_a_cuenta, v_factura.total) IS DISTINCT FROM NEW.importe THEN
    RAISE EXCEPTION 'la factura cargada tiene que estar en pesos, autorizada, ser a mano o de estadía, a cuenta corriente, tener cliente y cargarse por lo que va a la cuenta'
      USING ERRCODE = '23514', CONSTRAINT = 'factura_cargada_factura_valida';
  END IF;
  SELECT a.sentido, a.clase, a.naturaleza, a.importe, a.parte_id, a.origen_tipo, a.origen_id, a.origen_orden, a.registrado_por INTO v_asiento
    FROM public.asiento_de_saldo a WHERE a.empresa_id = NEW.empresa_id AND a.id = NEW.asiento_id;
  IF NOT FOUND OR v_asiento.sentido IS DISTINCT FROM 'A_COBRAR' OR v_asiento.clase IS DISTINCT FROM 'CARGO_DE_FACTURA_A_CUENTA' OR v_asiento.naturaleza IS DISTINCT FROM 'ORIGINAL'
     OR v_asiento.importe IS DISTINCT FROM NEW.importe OR v_asiento.parte_id IS DISTINCT FROM v_factura.receptor_parte_id OR v_asiento.registrado_por IS DISTINCT FROM NEW.cargada_por
     OR v_asiento.origen_tipo IS DISTINCT FROM 'fiscal.comprobante' OR v_asiento.origen_id IS DISTINCT FROM NEW.comprobante_id OR v_asiento.origen_orden IS DISTINCT FROM 1 THEN
    RAISE EXCEPTION 'el asiento de la marca tiene que ser el cargo de ESA factura, a su cliente y por lo que va a la cuenta'
      USING ERRCODE = '23514', CONSTRAINT = 'factura_cargada_asiento_valido';
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION nota_aplicada_factura_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_nota record;
  v_factura record;
  v_marca record;
  v_asiento record;
  v_ya numeric(18,2);
BEGIN
  IF NEW.factura_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.aplicada_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la nota la aplica a la cuenta la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'nota_aplicada_factura_persona_del_contexto';
  END IF;
  SELECT c.clase, c.estado, c.comprobante_asociado_id, c.creado_por INTO v_nota
    FROM public.comprobante c WHERE c.id = NEW.comprobante_id AND c.empresa_id = NEW.empresa_id;
  IF NOT FOUND OR v_nota.clase IS DISTINCT FROM 'NOTA_CREDITO' OR v_nota.estado IS DISTINCT FROM 'AUTORIZADO'
     OR v_nota.comprobante_asociado_id IS DISTINCT FROM NEW.factura_id OR v_nota.creado_por IS DISTINCT FROM NEW.aplicada_por THEN
    RAISE EXCEPTION 'la nota tiene que ser una nota de crédito autorizada de esa factura, aplicada por quien la emitió'
      USING ERRCODE = '23514', CONSTRAINT = 'nota_aplicada_factura_nota_valida';
  END IF;
  SELECT c.receptor_parte_id INTO v_factura
    FROM public.comprobante c WHERE c.id = NEW.factura_id AND c.empresa_id = NEW.empresa_id;
  SELECT f.resultado, f.asiento_id, f.importe INTO v_marca
    FROM public.factura_cargada_a_cuenta f WHERE f.comprobante_id = NEW.factura_id AND f.empresa_id = NEW.empresa_id;
  IF NOT FOUND OR v_marca.resultado IS DISTINCT FROM 'CARGADA' OR v_factura.receptor_parte_id IS NULL THEN
    RAISE EXCEPTION 'la factura de la nota tiene que estar cargada a la cuenta del cliente'
      USING ERRCODE = '23514', CONSTRAINT = 'nota_aplicada_factura_cargada';
  END IF;
  IF NEW.asiento_id IS NOT NULL THEN
    SELECT a.sentido, a.clase, a.importe, a.parte_id, a.origen_tipo, a.origen_id, a.origen_orden INTO v_asiento
      FROM public.asiento_de_saldo a WHERE a.empresa_id = NEW.empresa_id AND a.id = NEW.asiento_id;
    IF NOT FOUND OR v_asiento.sentido IS DISTINCT FROM 'A_COBRAR' OR v_asiento.clase IS DISTINCT FROM 'NOTA_DE_CREDITO_DE_VENTA'
       OR v_asiento.importe IS DISTINCT FROM -NEW.imputado OR v_asiento.parte_id IS DISTINCT FROM v_factura.receptor_parte_id
       OR v_asiento.origen_tipo IS DISTINCT FROM 'fiscal.comprobante' OR v_asiento.origen_id IS DISTINCT FROM NEW.comprobante_id OR v_asiento.origen_orden IS DISTINCT FROM 1 THEN
      RAISE EXCEPTION 'el asiento de la nota tiene que ser el de ESA nota, al cliente de la factura y por lo imputado'
        USING ERRCODE = '23514', CONSTRAINT = 'nota_aplicada_factura_asiento_valido';
    END IF;
  END IF;
  IF NEW.excedente_asiento_id IS NOT NULL THEN
    SELECT a.sentido, a.clase, a.importe, a.parte_id, a.origen_tipo, a.origen_id, a.origen_orden INTO v_asiento
      FROM public.asiento_de_saldo a WHERE a.empresa_id = NEW.empresa_id AND a.id = NEW.excedente_asiento_id;
    IF NOT FOUND OR v_asiento.sentido IS DISTINCT FROM 'A_COBRAR' OR v_asiento.clase IS DISTINCT FROM 'CREDITO_A_FAVOR'
       OR v_asiento.importe IS DISTINCT FROM -NEW.excedente OR v_asiento.parte_id IS DISTINCT FROM v_factura.receptor_parte_id
       OR v_asiento.origen_tipo IS DISTINCT FROM 'fiscal.comprobante' OR v_asiento.origen_id IS DISTINCT FROM NEW.comprobante_id OR v_asiento.origen_orden IS DISTINCT FROM 2 THEN
      RAISE EXCEPTION 'el saldo a favor de la nota tiene que ser el de ESA nota, al cliente de la factura y por el excedente'
        USING ERRCODE = '23514', CONSTRAINT = 'nota_aplicada_factura_excedente_valido';
    END IF;
  END IF;
  -- Las notas de una misma factura se turnan: el candado dura hasta el fin de la transacción y la suma ya ve lo confirmado por las anteriores.
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.empresa_id::text || NEW.factura_id::text, 0));
  SELECT coalesce(sum(n.asignado), 0) INTO v_ya FROM public.nota_de_credito_aplicada_a_cuenta n
    WHERE n.empresa_id = NEW.empresa_id AND n.factura_id = NEW.factura_id AND n.resultado = 'APLICADA';
  IF v_ya + NEW.asignado > v_marca.importe THEN
    RAISE EXCEPTION 'las notas de una factura no asignan a la cuenta más que lo que ella cargó'
      USING ERRCODE = '23514', CONSTRAINT = 'nota_aplicada_factura_tope';
  END IF;
  RETURN NEW;
END
$$;
