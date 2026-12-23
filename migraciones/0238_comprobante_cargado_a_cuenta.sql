-- 0238_comprobante_cargado_a_cuenta: una FACTURA cargada a mano «a cuenta» deja su CARGO en la cuenta corriente del cliente, como la emitida por el sistema (0209), y el cobro lo cancela (dueño: las facturas a
-- los organismos «se cargan a mano» «POR AHORA»). Solo agrega: una tabla (la marca, una por comprobante), sus validaciones, un control al anular el comprobante y otro al vincularle un cobro de caja.
-- No toca filas existentes ni rellena nada: las facturas cargadas antes quedan sin cargo (no se sabe si ya se cobraron por fuera).
-- Reusa la clase de asiento `CARGO_DE_FACTURA_A_CUENTA` (0209); el origen dice de cuál de las dos es (`ventas_cargadas.comprobante`).
-- Reversión: `migraciones/reversiones/0238_revertir_comprobante_cargado_a_cuenta.sql` (FRENA con filas).
DO $$
BEGIN
  IF to_regclass('public.comprobante_de_venta_cargado') IS NULL OR to_regclass('public.vinculo_de_cobro_de_venta_cargada') IS NULL
     OR to_regclass('public.factura_cargada_a_cuenta') IS NULL OR to_regprocedure('public.solo_insercion()') IS NULL OR to_regprocedure('public.app_persona_id()') IS NULL THEN
    RAISE EXCEPTION '0238 necesita 0154, 0157 y 0209 aplicadas antes' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE comprobante_cargado_a_cuenta (
  id             uuid NOT NULL DEFAULT uuidv7(),
  empresa_id     uuid NOT NULL,
  comprobante_id uuid NOT NULL,
  importe        numeric(18,2) NOT NULL,
  moneda         char(3) NOT NULL DEFAULT 'ARS',
  asiento_id     uuid NOT NULL,
  cargado_por    uuid NOT NULL,
  cargado_en     timestamptz NOT NULL,            -- el `ahora` de la aplicación
  creado_en      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT comprobante_a_cuenta_pkey PRIMARY KEY (empresa_id, id),
  CONSTRAINT comprobante_a_cuenta_comprobante_uk UNIQUE (empresa_id, comprobante_id),   -- un comprobante, un cargo
  CONSTRAINT comprobante_a_cuenta_asiento_uk UNIQUE (empresa_id, asiento_id),
  CONSTRAINT comprobante_a_cuenta_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT comprobante_a_cuenta_comprobante_fkey FOREIGN KEY (comprobante_id, empresa_id) REFERENCES comprobante_de_venta_cargado (id, empresa_id),
  CONSTRAINT comprobante_a_cuenta_asiento_fkey FOREIGN KEY (empresa_id, asiento_id) REFERENCES asiento_de_saldo (empresa_id, id),
  CONSTRAINT comprobante_a_cuenta_persona_fkey FOREIGN KEY (cargado_por) REFERENCES persona (id),
  CONSTRAINT comprobante_a_cuenta_moneda_ck CHECK (moneda = 'ARS'),
  CONSTRAINT comprobante_a_cuenta_importe_ck CHECK (importe > 0)
);

-- Al marcar: lo registra la persona del contexto; el comprobante es una FACTURA registrada «a cuenta» con cliente, y el asiento es SU cargo, a su cliente y por su total.
CREATE FUNCTION comprobante_a_cuenta_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_comprobante record;
  v_asiento record;
BEGIN
  IF NEW.cargado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'lo carga la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'comprobante_a_cuenta_persona';
  END IF;
  SELECT c.clase, c.estado, c.a_cuenta, c.cliente_id, c.total INTO v_comprobante
    FROM public.comprobante_de_venta_cargado c WHERE c.id = NEW.comprobante_id AND c.empresa_id = NEW.empresa_id;
  IF NOT FOUND OR v_comprobante.clase IS DISTINCT FROM 'FACTURA' OR v_comprobante.estado IS DISTINCT FROM 'REGISTRADO'
     OR NOT v_comprobante.a_cuenta OR v_comprobante.cliente_id IS NULL OR v_comprobante.total IS DISTINCT FROM NEW.importe THEN
    RAISE EXCEPTION 'solo una factura registrada a cuenta, con cliente, se carga por su total' USING ERRCODE = '23514', CONSTRAINT = 'comprobante_a_cuenta_comprobante_valido';
  END IF;
  SELECT a.sentido, a.clase, a.naturaleza, a.importe, a.parte_id, a.origen_tipo, a.origen_id, a.origen_orden INTO v_asiento
    FROM public.asiento_de_saldo a WHERE a.empresa_id = NEW.empresa_id AND a.id = NEW.asiento_id;
  IF NOT FOUND OR v_asiento.sentido IS DISTINCT FROM 'A_COBRAR' OR v_asiento.clase IS DISTINCT FROM 'CARGO_DE_FACTURA_A_CUENTA' OR v_asiento.naturaleza IS DISTINCT FROM 'ORIGINAL'
     OR v_asiento.importe IS DISTINCT FROM NEW.importe OR v_asiento.parte_id IS DISTINCT FROM v_comprobante.cliente_id
     OR v_asiento.origen_tipo IS DISTINCT FROM 'ventas_cargadas.comprobante' OR v_asiento.origen_id IS DISTINCT FROM NEW.comprobante_id OR v_asiento.origen_orden IS DISTINCT FROM 1 THEN
    RAISE EXCEPTION 'el asiento tiene que ser el cargo de ESE comprobante' USING ERRCODE = '23514', CONSTRAINT = 'comprobante_a_cuenta_asiento_valido';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER comprobante_a_cuenta_validar BEFORE INSERT ON comprobante_cargado_a_cuenta FOR EACH ROW EXECUTE FUNCTION comprobante_a_cuenta_validar();
CREATE TRIGGER comprobante_a_cuenta_solo_insercion BEFORE UPDATE OR DELETE ON comprobante_cargado_a_cuenta FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER comprobante_a_cuenta_sin_truncate BEFORE TRUNCATE ON comprobante_cargado_a_cuenta FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

-- Un comprobante con cargo no queda anulado con la deuda viva: al terminar la transacción su asiento tiene que estar anulado.
CREATE FUNCTION comprobante_anulado_sin_deuda() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.estado = 'ANULADO' AND EXISTS (
    SELECT 1 FROM public.comprobante_cargado_a_cuenta m
      JOIN public.saldo_de_asiento s ON s.empresa_id = m.empresa_id AND s.asiento_id = m.asiento_id
     WHERE m.empresa_id = NEW.empresa_id AND m.comprobante_id = NEW.id AND NOT s.anulado) THEN
    RAISE EXCEPTION 'anular el comprobante anula su cargo en la misma transacción' USING ERRCODE = '23514', CONSTRAINT = 'comprobante_anulado_con_cargo_vivo';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER comprobante_anulado_con_cargo_vivo AFTER UPDATE ON comprobante_de_venta_cargado DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION comprobante_anulado_sin_deuda();

-- Con cargo en el libro, la factura se cobra por la cuenta corriente: un cobro de caja vinculado dejaría la deuda abierta y la plata cobrada.
CREATE FUNCTION vinculo_sin_cargo_en_cuenta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF EXISTS (SELECT 1 FROM public.comprobante_cargado_a_cuenta m WHERE m.empresa_id = NEW.empresa_id AND m.comprobante_id = NEW.comprobante_id) THEN
    RAISE EXCEPTION 'la factura está en la cuenta corriente: se cobra por ahí' USING ERRCODE = '23514', CONSTRAINT = 'vcvc_comprobante_en_cuenta';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER vcvc_zz_sin_cargo_en_cuenta BEFORE INSERT ON vinculo_de_cobro_de_venta_cargada FOR EACH ROW EXECUTE FUNCTION vinculo_sin_cargo_en_cuenta();

REVOKE ALL ON comprobante_cargado_a_cuenta FROM PUBLIC;
GRANT SELECT ON comprobante_cargado_a_cuenta TO pedernal_app;
GRANT INSERT (empresa_id, comprobante_id, importe, asiento_id, cargado_por, cargado_en) ON comprobante_cargado_a_cuenta TO pedernal_app;
ALTER TABLE comprobante_cargado_a_cuenta ENABLE ROW LEVEL SECURITY;
ALTER TABLE comprobante_cargado_a_cuenta FORCE ROW LEVEL SECURITY;
CREATE POLICY comprobante_a_cuenta_app_leer ON comprobante_cargado_a_cuenta FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY comprobante_a_cuenta_app_alta ON comprobante_cargado_a_cuenta FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
