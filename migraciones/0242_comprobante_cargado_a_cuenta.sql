-- 0242_comprobante_cargado_a_cuenta: una FACTURA cargada a mano «a cuenta» deja su CARGO en la cuenta corriente del cliente, como la emitida por el sistema (0209), y el cobro lo cancela (dueño: las facturas a
-- los organismos «se cargan a mano» «POR AHORA»). Solo agrega: una tabla (la marca, una por comprobante), sus validaciones, un control al anular el comprobante y otro al vincularle un cobro de caja.
-- La factura puede INCLUIR tickets ya vendidos a cuenta al mismo cliente (dueño, «1 A», 23/12/2026): su deuda es el total MENOS la de esos tickets; un ticket está en una sola factura vigente, no se anula ni se corrige mientras esté,
-- y no se factura además por el sistema. Queda registrado si se eligió «incluye tickets» o «es deuda nueva», quién y cuándo.
-- No toca filas existentes ni rellena nada: las facturas cargadas antes quedan sin cargo (no se sabe si ya se cobraron por fuera).
-- Reusa la clase de asiento `CARGO_DE_FACTURA_A_CUENTA` (0209); el origen dice de cuál de las dos es (`ventas_cargadas.comprobante`).
-- Reversión: `migraciones/reversiones/0242_revertir_comprobante_cargado_a_cuenta.sql` (FRENA con filas).
DO $$
BEGIN
  IF to_regclass('public.comprobante_de_venta_cargado') IS NULL OR to_regclass('public.vinculo_de_cobro_de_venta_cargada') IS NULL
     OR to_regclass('public.factura_cargada_a_cuenta') IS NULL OR to_regclass('public.ticket') IS NULL OR to_regclass('public.documento_de_ticket') IS NULL OR to_regprocedure('public.solo_insercion()') IS NULL OR to_regprocedure('public.app_persona_id()') IS NULL THEN
    RAISE EXCEPTION '0242 necesita 0154, 0157 y 0209 aplicadas antes' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE comprobante_cargado_a_cuenta (
  id             uuid NOT NULL DEFAULT uuidv7(),
  empresa_id     uuid NOT NULL,
  comprobante_id uuid NOT NULL,
  importe        numeric(18,2) NOT NULL,
  moneda         char(3) NOT NULL DEFAULT 'ARS',
  asiento_id     uuid,                            -- NULL solo si los tickets incluidos ya cubren todo el total
  eleccion       text NOT NULL,                   -- SIN_TICKETS (no había) | INCLUYE_TICKETS | DEUDA_NUEVA
  tickets_pendientes integer NOT NULL,            -- cuántos tickets sin facturar tenía el cliente al cargar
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
  CONSTRAINT comprobante_a_cuenta_importe_ck CHECK (importe >= 0),
  CONSTRAINT comprobante_a_cuenta_forma_ck CHECK ((importe > 0) = (asiento_id IS NOT NULL)),
  CONSTRAINT comprobante_a_cuenta_eleccion_ck CHECK (
    tickets_pendientes >= 0 AND (
      (eleccion = 'SIN_TICKETS' AND tickets_pendientes = 0) OR (eleccion IN ('INCLUYE_TICKETS', 'DEUDA_NUEVA') AND tickets_pendientes > 0)))
);

-- Al marcar: lo registra la persona del contexto; el comprobante es una FACTURA registrada «a cuenta» con cliente, y el asiento es SU cargo, a su cliente y por su total.
CREATE FUNCTION cargo_de_comprobante_validar() RETURNS trigger LANGUAGE plpgsql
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
     OR NOT v_comprobante.a_cuenta OR v_comprobante.cliente_id IS NULL OR NEW.importe > v_comprobante.total THEN
    RAISE EXCEPTION 'solo una factura registrada a cuenta, con cliente, se carga, y por no más que su total' USING ERRCODE = '23514', CONSTRAINT = 'comprobante_a_cuenta_comprobante_valido';
  END IF;
  IF NEW.asiento_id IS NULL THEN
    RETURN NEW;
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
CREATE TRIGGER comprobante_a_cuenta_validar BEFORE INSERT ON comprobante_cargado_a_cuenta FOR EACH ROW EXECUTE FUNCTION cargo_de_comprobante_validar();
CREATE TRIGGER comprobante_a_cuenta_solo_insercion BEFORE UPDATE OR DELETE ON comprobante_cargado_a_cuenta FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER comprobante_a_cuenta_sin_truncate BEFORE TRUNCATE ON comprobante_cargado_a_cuenta FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

-- Los tickets que la factura incluye: el importe es la deuda que el ticket ya generó. No se borra: al anular la factura se suelta (vigente = false), con quién y cuándo.
CREATE TABLE ticket_de_comprobante_cargado (
  id              uuid NOT NULL DEFAULT uuidv7(),
  empresa_id      uuid NOT NULL,
  comprobante_id  uuid NOT NULL,
  ticket_id       uuid NOT NULL,
  importe         numeric(18,2) NOT NULL,
  moneda          char(3) NOT NULL DEFAULT 'ARS',
  vigente         boolean NOT NULL DEFAULT true,
  vinculado_por   uuid NOT NULL,
  vinculado_en    timestamptz NOT NULL,
  soltado_por     uuid,
  soltado_en      timestamptz,
  creado_en       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ticket_de_comprobante_pkey PRIMARY KEY (empresa_id, id),
  CONSTRAINT ticket_de_comprobante_uk UNIQUE (empresa_id, comprobante_id, ticket_id),
  CONSTRAINT ticket_de_comprobante_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT ticket_de_comprobante_comprobante_fkey FOREIGN KEY (comprobante_id, empresa_id) REFERENCES comprobante_de_venta_cargado (id, empresa_id),
  CONSTRAINT ticket_de_comprobante_ticket_fkey FOREIGN KEY (ticket_id, empresa_id) REFERENCES ticket (id, empresa_id),
  CONSTRAINT ticket_de_comprobante_persona_fkey FOREIGN KEY (vinculado_por) REFERENCES persona (id),
  CONSTRAINT ticket_de_comprobante_soltado_fkey FOREIGN KEY (soltado_por) REFERENCES persona (id),
  CONSTRAINT ticket_de_comprobante_moneda_ck CHECK (moneda = 'ARS'),
  CONSTRAINT ticket_de_comprobante_importe_ck CHECK (importe > 0),
  CONSTRAINT ticket_de_comprobante_vigencia_ck CHECK (vigente = (soltado_en IS NULL) AND vigente = (soltado_por IS NULL))
);
-- Un ticket, en una sola factura vigente: aunque dos personas carguen a la vez.
CREATE UNIQUE INDEX ticket_de_comprobante_vigente_uk ON ticket_de_comprobante_cargado (empresa_id, ticket_id) WHERE vigente;

-- Al incluir un ticket: se toma la fila del ticket (se turna con facturarlo, anularlo y corregirlo) y se exige que sea del mismo cliente y sucursal que la factura, vivo, sin facturar por el sistema y con su deuda por ese importe.
CREATE FUNCTION inclusion_de_ticket_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_ticket record;
  v_comprobante record;
BEGIN
  IF NEW.vinculado_por IS DISTINCT FROM public.app_persona_id() OR NEW.vigente IS NOT TRUE THEN
    RAISE EXCEPTION 'lo incluye la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'ticket_de_comprobante_persona';
  END IF;
  SELECT t.estado, t.sucursal_id, t.cargado_a_parte_id INTO v_ticket
    FROM public.ticket t WHERE t.empresa_id = NEW.empresa_id AND t.id = NEW.ticket_id FOR UPDATE;
  SELECT c.estado, c.sucursal_id, c.cliente_id INTO v_comprobante
    FROM public.comprobante_de_venta_cargado c WHERE c.empresa_id = NEW.empresa_id AND c.id = NEW.comprobante_id;
  IF v_ticket.estado IS NULL OR v_comprobante.estado IS DISTINCT FROM 'REGISTRADO' OR v_ticket.estado = 'ANULADO'
     OR v_ticket.cargado_a_parte_id IS DISTINCT FROM v_comprobante.cliente_id OR v_ticket.sucursal_id IS DISTINCT FROM v_comprobante.sucursal_id
     OR EXISTS (SELECT 1 FROM public.documento_de_ticket d WHERE d.empresa_id = NEW.empresa_id AND d.ticket_id = NEW.ticket_id AND d.vigente)
     OR NOT EXISTS (
       SELECT 1 FROM public.asiento_de_saldo a JOIN public.saldo_de_asiento s ON s.empresa_id = a.empresa_id AND s.asiento_id = a.id
        WHERE a.empresa_id = NEW.empresa_id AND a.origen_tipo = 'ventas.ticket' AND a.origen_id = NEW.ticket_id AND a.clase = 'CARGO_DE_VENTA_A_CUENTA'
          AND a.naturaleza = 'ORIGINAL' AND NOT s.anulado AND a.parte_id = v_comprobante.cliente_id AND a.importe = NEW.importe) THEN
    RAISE EXCEPTION 'ese ticket no se puede incluir en esta factura' USING ERRCODE = '23514', CONSTRAINT = 'ticket_de_comprobante_disponible';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER ticket_de_comprobante_validar BEFORE INSERT ON ticket_de_comprobante_cargado FOR EACH ROW EXECUTE FUNCTION inclusion_de_ticket_validar();

CREATE FUNCTION inclusion_de_ticket_solo_se_suelta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF OLD.vigente IS NOT TRUE OR NEW.vigente IS NOT FALSE OR NEW.soltado_por IS DISTINCT FROM public.app_persona_id()
     OR NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.comprobante_id IS DISTINCT FROM OLD.comprobante_id
     OR NEW.ticket_id IS DISTINCT FROM OLD.ticket_id OR NEW.importe IS DISTINCT FROM OLD.importe OR NEW.moneda IS DISTINCT FROM OLD.moneda
     OR NEW.vinculado_por IS DISTINCT FROM OLD.vinculado_por OR NEW.vinculado_en IS DISTINCT FROM OLD.vinculado_en OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'un ticket incluido solo se suelta' USING ERRCODE = '23514', CONSTRAINT = 'ticket_de_comprobante_inmutable';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER ticket_de_comprobante_solo_se_suelta BEFORE UPDATE ON ticket_de_comprobante_cargado FOR EACH ROW EXECUTE FUNCTION inclusion_de_ticket_solo_se_suelta();
CREATE TRIGGER ticket_de_comprobante_sin_borrado BEFORE DELETE ON ticket_de_comprobante_cargado FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER ticket_de_comprobante_sin_truncate BEFORE TRUNCATE ON ticket_de_comprobante_cargado FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

-- Al terminar la transacción, lo cargado cierra: deuda = total de la factura menos los tickets incluidos, y hay tickets si y solo si se eligió incluirlos.
CREATE FUNCTION cargo_de_comprobante_cuadra() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_comprobante uuid := NEW.comprobante_id;
  v_marca record;
  v_total numeric(18,2);
  v_tickets numeric(18,2);
  v_cuantos integer;
BEGIN
  SELECT m.importe, m.eleccion INTO v_marca FROM public.comprobante_cargado_a_cuenta m WHERE m.empresa_id = NEW.empresa_id AND m.comprobante_id = v_comprobante;
  SELECT c.total INTO v_total FROM public.comprobante_de_venta_cargado c WHERE c.empresa_id = NEW.empresa_id AND c.id = v_comprobante;
  SELECT coalesce(sum(t.importe), 0), count(*) INTO v_tickets, v_cuantos
    FROM public.ticket_de_comprobante_cargado t WHERE t.empresa_id = NEW.empresa_id AND t.comprobante_id = v_comprobante;
  IF v_marca.eleccion IS NULL OR v_marca.importe + v_tickets IS DISTINCT FROM v_total OR (v_marca.eleccion = 'INCLUYE_TICKETS') IS DISTINCT FROM (v_cuantos > 0) THEN
    RAISE EXCEPTION 'la deuda y los tickets no cierran con el total de la factura' USING ERRCODE = '23514', CONSTRAINT = 'comprobante_a_cuenta_cuadra';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER comprobante_a_cuenta_cuadra AFTER INSERT ON comprobante_cargado_a_cuenta DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION cargo_de_comprobante_cuadra();
CREATE CONSTRAINT TRIGGER ticket_de_comprobante_cuadra AFTER INSERT ON ticket_de_comprobante_cargado DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION cargo_de_comprobante_cuadra();

-- Un ticket incluido en una factura vigente no se anula ni se corrige (primero se anula la factura), y no se factura además por el sistema.
CREATE FUNCTION ticket_incluido_no_cambia() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF (NEW.estado = 'ANULADO' AND OLD.estado IS DISTINCT FROM 'ANULADO' OR NEW.ejemplar_vigente IS DISTINCT FROM OLD.ejemplar_vigente)
     AND EXISTS (SELECT 1 FROM public.ticket_de_comprobante_cargado t WHERE t.empresa_id = NEW.empresa_id AND t.ticket_id = NEW.id AND t.vigente) THEN
    RAISE EXCEPTION 'el ticket está en una factura: primero se anula la factura' USING ERRCODE = '23514', CONSTRAINT = 'ticket_incluido_en_factura';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER ticket_zz_incluido_no_cambia BEFORE UPDATE ON ticket FOR EACH ROW EXECUTE FUNCTION ticket_incluido_no_cambia();

CREATE FUNCTION documento_de_ticket_incluido() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF EXISTS (SELECT 1 FROM public.ticket_de_comprobante_cargado t WHERE t.empresa_id = NEW.empresa_id AND t.ticket_id = NEW.ticket_id AND t.vigente) THEN
    RAISE EXCEPTION 'el ticket ya está en una factura cargada' USING ERRCODE = '23514', CONSTRAINT = 'documento_ticket_en_factura_cargada';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER documento_zz_no_incluido BEFORE INSERT ON documento_de_ticket FOR EACH ROW EXECUTE FUNCTION documento_de_ticket_incluido();

-- Un comprobante con cargo no queda anulado con la deuda viva: al terminar la transacción su asiento tiene que estar anulado.
CREATE FUNCTION cargo_vivo_al_anular() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.estado = 'ANULADO' AND (EXISTS (
    SELECT 1 FROM public.comprobante_cargado_a_cuenta m
      JOIN public.saldo_de_asiento s ON s.empresa_id = m.empresa_id AND s.asiento_id = m.asiento_id
     WHERE m.empresa_id = NEW.empresa_id AND m.comprobante_id = NEW.id AND NOT s.anulado)
    OR EXISTS (SELECT 1 FROM public.ticket_de_comprobante_cargado t WHERE t.empresa_id = NEW.empresa_id AND t.comprobante_id = NEW.id AND t.vigente)) THEN
    RAISE EXCEPTION 'anular el comprobante anula su cargo en la misma transacción' USING ERRCODE = '23514', CONSTRAINT = 'comprobante_anulado_con_cargo_vivo';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER comprobante_anulado_con_cargo_vivo AFTER UPDATE ON comprobante_de_venta_cargado DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION cargo_vivo_al_anular();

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
GRANT INSERT (empresa_id, comprobante_id, importe, asiento_id, eleccion, tickets_pendientes, cargado_por, cargado_en) ON comprobante_cargado_a_cuenta TO pedernal_app;
ALTER TABLE comprobante_cargado_a_cuenta ENABLE ROW LEVEL SECURITY;
ALTER TABLE comprobante_cargado_a_cuenta FORCE ROW LEVEL SECURITY;
CREATE POLICY comprobante_a_cuenta_app_leer ON comprobante_cargado_a_cuenta FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY comprobante_a_cuenta_app_alta ON comprobante_cargado_a_cuenta FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
REVOKE ALL ON ticket_de_comprobante_cargado FROM PUBLIC;
GRANT SELECT ON ticket_de_comprobante_cargado TO pedernal_app;
GRANT INSERT (empresa_id, comprobante_id, ticket_id, importe, vinculado_por, vinculado_en) ON ticket_de_comprobante_cargado TO pedernal_app;
GRANT UPDATE (vigente, soltado_por, soltado_en) ON ticket_de_comprobante_cargado TO pedernal_app;
ALTER TABLE ticket_de_comprobante_cargado ENABLE ROW LEVEL SECURITY;
ALTER TABLE ticket_de_comprobante_cargado FORCE ROW LEVEL SECURITY;
CREATE POLICY ticket_de_comprobante_app_leer ON ticket_de_comprobante_cargado FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY ticket_de_comprobante_app_alta ON ticket_de_comprobante_cargado FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY ticket_de_comprobante_app_soltar ON ticket_de_comprobante_cargado FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id())) WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
