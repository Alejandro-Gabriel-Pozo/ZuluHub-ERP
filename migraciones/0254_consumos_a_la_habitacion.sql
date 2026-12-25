-- 0254_consumos_a_la_habitacion: un ticket del bar se carga a la cuenta de una estadía con el huésped en la casa (DEC-RES-101 a 104, acta A-69). NUMERACIÓN PROVISORIA: la fija quien integra.
--
--  * `ticket.cargado_a_estadia_id`: el ticket queda EMITIDO, sin sesión de caja ni cobranza (no es plata en la caja del bar). La base exige la estadía EN_CASA, de su misma sucursal y que permita consumos.
--  * `cargo_de_folio`: origen CONSUMO, atado al ticket y por su total exacto; `renglon_id` y `producto_id` pasan a nulos SOLO para ese origen (los de las noches siguen obligatorios por CHECK).
--  * `estadia.permite_consumos` (viene en sí; la aplicación lo cambia con dos permisos distintos para «no» y para volver a «sí»).
--  * Solo se carga a la cuenta del huésped (persona con ficha); una agencia o empresa, un alta rápida o sin ficha se rechazan. El ticket cargado no se factura por separado.
--  * Un ticket cargado tiene exactamente un cargo vivo, y uno anulado ninguno (se verifica al confirmar). Anular después de la salida no se puede (lo corregirá el ajuste, en otro tramo).
-- No cambia ninguna función anterior: los disparadores de las noches se acotan a sus filas y los de consumos son propios. No toca filas existentes.
-- Bloqueos: `ALTER TABLE` sobre `ticket` y `cargo_de_folio` toma ACCESS EXCLUSIVE; las columnas nuevas no reescriben la tabla, pero la clave foránea, los CHECK y los índices la recorren una vez.
-- Reversión: `migraciones/reversiones/0254_revertir_consumos_a_la_habitacion.sql` (FRENA con datos).
DO $$
BEGIN
  IF to_regclass('public.ticket') IS NULL OR to_regclass('public.cargo_de_folio') IS NULL OR to_regclass('public.estadia') IS NULL
     OR to_regclass('public.cobranza_de_ticket') IS NULL OR to_regprocedure('public.app_persona_id()') IS NULL THEN
    RAISE EXCEPTION '0254 necesita 0028 y 0214 aplicadas antes' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE estadia ADD COLUMN permite_consumos boolean NOT NULL DEFAULT true;

ALTER TABLE ticket ADD COLUMN cargado_a_estadia_id uuid;
ALTER TABLE ticket ADD CONSTRAINT ticket_cargado_a_estadia_fkey
  FOREIGN KEY (cargado_a_estadia_id, empresa_id, sucursal_id) REFERENCES estadia (id, empresa_id, sucursal_id);
ALTER TABLE ticket ADD CONSTRAINT ticket_habitacion_ck CHECK (
  cargado_a_estadia_id IS NULL
  OR (estado IN ('EMITIDO', 'ANULADO') AND sesion_de_caja_id IS NULL AND cargado_a_parte_id IS NULL AND total > 0)
);
CREATE INDEX ticket_cargado_a_estadia_ix ON ticket (empresa_id, cargado_a_estadia_id) WHERE cargado_a_estadia_id IS NOT NULL;

ALTER TABLE cargo_de_folio ADD COLUMN ticket_id uuid;
ALTER TABLE cargo_de_folio ALTER COLUMN renglon_id DROP NOT NULL;
ALTER TABLE cargo_de_folio ALTER COLUMN producto_id DROP NOT NULL;
ALTER TABLE cargo_de_folio ADD CONSTRAINT cargo_ticket_fkey FOREIGN KEY (ticket_id, empresa_id) REFERENCES ticket (id, empresa_id);
ALTER TABLE cargo_de_folio DROP CONSTRAINT cargo_origen_ck;
ALTER TABLE cargo_de_folio ADD CONSTRAINT cargo_origen_ck CHECK (origen IN ('NOCHE_LIQUIDADA', 'NOCHE_NO_DORMIDA', 'CONSUMO'));
ALTER TABLE cargo_de_folio ADD CONSTRAINT cargo_forma_ck CHECK (
  CASE WHEN origen = 'CONSUMO' THEN ticket_id IS NOT NULL AND renglon_id IS NULL AND producto_id IS NULL
       ELSE ticket_id IS NULL AND renglon_id IS NOT NULL AND producto_id IS NOT NULL END
);
CREATE UNIQUE INDEX cargo_por_ticket_uk ON cargo_de_folio (empresa_id, ticket_id)
  WHERE (ticket_id IS NOT NULL AND anula_cargo_id IS NULL AND anulado_por_id IS NULL);
CREATE INDEX cargo_por_ticket_idx ON cargo_de_folio (empresa_id, ticket_id) WHERE ticket_id IS NOT NULL;

-- El ticket que nace cargado a una habitación: la estadía se toma FOR SHARE, así la salida a la vez espera o esta venta se rechaza.
CREATE FUNCTION ticket_de_habitacion_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_estado text;
  v_permite boolean;
  v_parte uuid;
BEGIN
  SELECT e.estado, e.permite_consumos, e.parte_id INTO v_estado, v_permite, v_parte FROM public.estadia e
   WHERE e.id = NEW.cargado_a_estadia_id AND e.empresa_id = NEW.empresa_id AND e.sucursal_id = NEW.sucursal_id FOR SHARE;
  IF v_estado IS DISTINCT FROM 'EN_CASA' THEN
    RAISE EXCEPTION 'solo se carga a una estadía con el huésped en la casa' USING ERRCODE = '23514', CONSTRAINT = 'ticket_estadia_no_en_casa';
  END IF;
  IF v_permite IS NOT TRUE THEN
    RAISE EXCEPTION 'la estadía no permite cargar consumos' USING ERRCODE = '23514', CONSTRAINT = 'ticket_estadia_sin_consumos';
  END IF;
  -- Solo al folio del huésped: una persona con ficha (no una agencia o empresa, ni un alta rápida) y sin otra persona como responsable de la cuenta.
  PERFORM 1 FROM public.parte p
   WHERE p.id = v_parte AND p.empresa_id = NEW.empresa_id AND p.naturaleza = 'HUMANA' AND p.estado = 'ACTIVA' AND NOT p.es_atajo FOR SHARE;
  IF NOT FOUND OR EXISTS (
    SELECT 1 FROM public.vinculo_folio_estadia v
      JOIN public.folio f ON f.id = v.folio_id AND f.empresa_id = v.empresa_id
     WHERE v.estadia_id = NEW.cargado_a_estadia_id AND v.empresa_id = NEW.empresa_id AND v.principal AND f.responsable_parte_id <> v_parte
  ) THEN
    RAISE EXCEPTION 'la estadía no permite cargar consumos: la cuenta no es del huésped' USING ERRCODE = '23514', CONSTRAINT = 'ticket_estadia_sin_consumos';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER ticket_de_habitacion_alta BEFORE INSERT ON ticket
  FOR EACH ROW WHEN (NEW.cargado_a_estadia_id IS NOT NULL) EXECUTE FUNCTION ticket_de_habitacion_validar_alta();

-- La estadía del ticket no cambia, y un ticket cargado no se corrige: se anula y se rehace.
CREATE FUNCTION ticket_de_habitacion_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.cargado_a_estadia_id IS DISTINCT FROM OLD.cargado_a_estadia_id THEN
    RAISE EXCEPTION 'la habitación cargada al ticket no se cambia' USING ERRCODE = '23514', CONSTRAINT = 'ticket_cargado_a_estadia_inmutable';
  END IF;
  IF NEW.cargado_a_estadia_id IS NOT NULL AND NEW.ejemplar_vigente IS DISTINCT FROM OLD.ejemplar_vigente AND NEW.estado <> 'ANULADO' THEN
    RAISE EXCEPTION 'un ticket cargado a una habitación no se corrige' USING ERRCODE = '23514', CONSTRAINT = 'ticket_de_habitacion_no_se_corrige';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER ticket_de_habitacion_cambio BEFORE UPDATE ON ticket
  FOR EACH ROW EXECUTE FUNCTION ticket_de_habitacion_validar_cambio();

CREATE FUNCTION cobranza_de_habitacion_rechazar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF EXISTS (SELECT 1 FROM public.ticket t WHERE t.id = NEW.ticket_id AND t.empresa_id = NEW.empresa_id AND t.cargado_a_estadia_id IS NOT NULL) THEN
    RAISE EXCEPTION 'un ticket cargado a una habitación no se cobra en la caja del bar' USING ERRCODE = '23514', CONSTRAINT = 'cobranza_de_ticket_de_habitacion';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER cobranza_de_habitacion_alta BEFORE INSERT ON cobranza_de_ticket
  FOR EACH ROW EXECUTE FUNCTION cobranza_de_habitacion_rechazar();

-- Mientras está cargado a una habitación no se factura por separado (la factura de la estadía es otro tramo).
CREATE FUNCTION documento_de_habitacion_rechazar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF EXISTS (SELECT 1 FROM public.ticket t WHERE t.id = NEW.ticket_id AND t.empresa_id = NEW.empresa_id AND t.cargado_a_estadia_id IS NOT NULL) THEN
    RAISE EXCEPTION 'un ticket cargado a una habitación no se factura por separado' USING ERRCODE = '23514', CONSTRAINT = 'ticket_de_habitacion_no_se_factura';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER documento_zz_no_de_habitacion BEFORE INSERT ON documento_de_ticket
  FOR EACH ROW EXECUTE FUNCTION documento_de_habitacion_rechazar();

-- Los disparadores de las noches (0214) siguen igual, solo para sus filas.
DROP TRIGGER cargo_de_folio_alta ON cargo_de_folio;
CREATE TRIGGER cargo_de_folio_alta BEFORE INSERT ON cargo_de_folio
  FOR EACH ROW WHEN (NEW.origen <> 'CONSUMO') EXECUTE FUNCTION cargo_de_folio_validar_alta();
DROP TRIGGER cargo_coherente ON cargo_de_folio;
CREATE CONSTRAINT TRIGGER cargo_coherente AFTER INSERT OR UPDATE ON cargo_de_folio
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.origen <> 'CONSUMO') EXECUTE FUNCTION cargo_verificar_renglon();

CREATE FUNCTION cargo_de_consumo_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_estado_del_folio text;
  v_estado_de_la_estadia text;
  v_fecha_del_ticket date;
  v_zona text;
  v_corte time;
BEGIN
  IF NEW.cargado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el cargo lo hace la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'cargo_persona_del_contexto';
  END IF;
  IF NEW.anulado_por_id IS NOT NULL THEN
    RAISE EXCEPTION 'un cargo nace vivo' USING ERRCODE = '23514', CONSTRAINT = 'cargo_nace_vivo';
  END IF;
  SELECT f.estado INTO v_estado_del_folio FROM public.folio f WHERE f.id = NEW.folio_id AND f.empresa_id = NEW.empresa_id FOR SHARE;
  IF v_estado_del_folio IS DISTINCT FROM 'ABIERTO' THEN
    RAISE EXCEPTION 'una cuenta cerrada no admite cargos' USING ERRCODE = '23514', CONSTRAINT = 'cargo_cuenta_cerrada';
  END IF;
  -- Cargar y anular, solo antes de la salida.
  SELECT e.estado INTO v_estado_de_la_estadia FROM public.estadia e WHERE e.id = NEW.estadia_id AND e.empresa_id = NEW.empresa_id FOR SHARE;
  IF v_estado_de_la_estadia IS DISTINCT FROM 'EN_CASA' THEN
    RAISE EXCEPTION 'la estadía ya no está en la casa' USING ERRCODE = '23514', CONSTRAINT = 'cargo_estadia_no_en_casa';
  END IF;
  IF NEW.anula_cargo_id IS NULL THEN
    SELECT t.fecha_negocio INTO v_fecha_del_ticket FROM public.ticket t
     WHERE t.id = NEW.ticket_id AND t.empresa_id = NEW.empresa_id AND t.sucursal_id = NEW.sucursal_id
       AND t.cargado_a_estadia_id = NEW.estadia_id AND t.estado = 'EMITIDO' AND t.total = NEW.importe;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'el cargo es el total del ticket cargado a esa estadía' USING ERRCODE = '23514', CONSTRAINT = 'cargo_de_su_ticket';
    END IF;
    -- El cargo cae en la misma jornada que la venta.
    NEW.fecha_negocio := v_fecha_del_ticket;
  ELSE
    IF NOT EXISTS (
      SELECT 1 FROM public.cargo_de_folio c
       WHERE c.id = NEW.anula_cargo_id AND c.empresa_id = NEW.empresa_id AND c.folio_id = NEW.folio_id AND c.anula_cargo_id IS NULL
         AND c.ticket_id = NEW.ticket_id AND c.estadia_id = NEW.estadia_id AND c.importe = -NEW.importe AND c.origen = NEW.origen
    ) THEN
      RAISE EXCEPTION 'el inverso es el negativo exacto de un cargo, del mismo ticket' USING ERRCODE = '23514', CONSTRAINT = 'cargo_inverso_exacto';
    END IF;
    SELECT e.zona_horaria, s.hora_de_corte INTO v_zona, v_corte
      FROM public.empresa e JOIN public.sucursal s ON s.empresa_id = e.id
     WHERE e.id = NEW.empresa_id AND s.id = NEW.sucursal_id;
    NEW.fecha_negocio := public.fecha_de_negocio(NEW.cargado_en, v_zona, v_corte);
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER cargo_de_consumo_alta BEFORE INSERT ON cargo_de_folio
  FOR EACH ROW WHEN (NEW.origen = 'CONSUMO') EXECUTE FUNCTION cargo_de_consumo_validar_alta();

-- Al confirmar (se verifica desde las dos tablas): un ticket cargado tiene un cargo vivo, uno anulado ninguno, y cada anulado con su inverso.
CREATE FUNCTION consumo_verificar_ticket() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_ticket uuid;
  v_estado text;
  v_vivos bigint;
BEGIN
  IF TG_TABLE_NAME = 'ticket' THEN
    v_ticket := NEW.id;
  ELSE
    v_ticket := NEW.ticket_id;
    IF EXISTS (
      SELECT 1 FROM public.cargo_de_folio c
       WHERE c.empresa_id = NEW.empresa_id AND c.ticket_id = v_ticket
         AND ((c.anulado_por_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.cargo_de_folio i WHERE i.id = c.anulado_por_id AND i.empresa_id = c.empresa_id AND i.anula_cargo_id = c.id))
           OR (c.anula_cargo_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.cargo_de_folio o WHERE o.id = c.anula_cargo_id AND o.empresa_id = c.empresa_id AND o.anulado_por_id = c.id)))
    ) THEN
      RAISE EXCEPTION 'un cargo anulado y su inverso se corresponden' USING ERRCODE = '23514', CONSTRAINT = TG_NAME;
    END IF;
  END IF;
  SELECT t.estado INTO v_estado FROM public.ticket t WHERE t.id = v_ticket AND t.empresa_id = NEW.empresa_id;
  SELECT count(*) INTO v_vivos FROM public.cargo_de_folio c
   WHERE c.empresa_id = NEW.empresa_id AND c.ticket_id = v_ticket AND c.anula_cargo_id IS NULL AND c.anulado_por_id IS NULL;
  IF v_vivos <> (CASE WHEN v_estado = 'EMITIDO' THEN 1 ELSE 0 END) THEN
    RAISE EXCEPTION 'un ticket cargado a una habitación tiene exactamente un cargo, y uno anulado ninguno' USING ERRCODE = '23514', CONSTRAINT = TG_NAME;
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER consumo_cargo_coherente AFTER INSERT OR UPDATE ON cargo_de_folio
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.origen = 'CONSUMO') EXECUTE FUNCTION consumo_verificar_ticket();
CREATE CONSTRAINT TRIGGER consumo_ticket_coherente AFTER INSERT OR UPDATE ON ticket
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.cargado_a_estadia_id IS NOT NULL) EXECUTE FUNCTION consumo_verificar_ticket();

REVOKE ALL ON FUNCTION ticket_de_habitacion_validar_alta(), ticket_de_habitacion_validar_cambio(), cobranza_de_habitacion_rechazar(),
  cargo_de_consumo_validar_alta(), consumo_verificar_ticket(), documento_de_habitacion_rechazar() FROM PUBLIC;
GRANT UPDATE (permite_consumos) ON estadia TO pedernal_app;
GRANT INSERT (cargado_a_estadia_id) ON ticket TO pedernal_app;
GRANT INSERT (ticket_id) ON cargo_de_folio TO pedernal_app;
