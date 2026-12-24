-- 0249_cuenta_cerrada_sin_consumo: el registro de cada cuenta de mesa que se cierra SIN COBRAR NADA (dueño, 24/12/2026, hoja 8, punto 6 A). Es la base del reporte por día y persona y conserva lo que se dejó de cobrar: al anular los platos el total de la cuenta queda en 0.
--
-- QUÉ HACE (solo agrega: una tabla nueva, sus disparadores, permisos y políticas; no toca ninguna fila ni ninguna restricción):
--  Una fila por cuenta (`cuenta_cerrada_sin_consumo_cuenta_uk`): dos toques o dos personas a la vez dejan UNA.
--  Al insertar, la BASE toma la cuenta FOR UPDATE y exige que esté ABIERTA, sea de esa sucursal y sin ticket, y que el importe sea el total de ese momento; la jornada la pone la base.
--  Al confirmar (diferido), la cuenta tiene que haber quedado ANULADA: no queda registro de una cuenta que siguió abierta o se cobró.
--  Solo inserción: ni UPDATE, ni DELETE, ni TRUNCATE.

CREATE TABLE cuenta_cerrada_sin_consumo (
  id          uuid NOT NULL DEFAULT uuidv7(),
  empresa_id  uuid NOT NULL REFERENCES empresa (id),
  sucursal_id uuid NOT NULL,
  cuenta_id   uuid NOT NULL,
  jornada     date NOT NULL,
  moneda      text NOT NULL DEFAULT 'ARS' CONSTRAINT cuenta_cerrada_sin_consumo_moneda_ck CHECK (moneda = 'ARS'),
  importe     numeric(18,2) NOT NULL CONSTRAINT cuenta_cerrada_sin_consumo_importe_ck CHECK (importe >= 0 AND importe < 1000000000),
  motivo      text NOT NULL CONSTRAINT cuenta_cerrada_sin_consumo_motivo_ck CHECK (
                motivo = btrim(motivo) AND char_length(motivo) BETWEEN 1 AND 500
                AND motivo ~ '^[A-Za-zÀ-ÖØ-öø-ÿ0-9 .,;:!?¿¡()/%$#&''"°ºª+*_-]+$'),
  cerrada_por uuid NOT NULL REFERENCES persona (id),
  cerrada_en  timestamptz NOT NULL,
  creado_en   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cuenta_cerrada_sin_consumo_pkey PRIMARY KEY (id),
  CONSTRAINT cuenta_cerrada_sin_consumo_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT cuenta_cerrada_sin_consumo_cuenta_uk UNIQUE (empresa_id, cuenta_id),
  CONSTRAINT cuenta_cerrada_sin_consumo_cuenta_fkey FOREIGN KEY (cuenta_id, empresa_id) REFERENCES cuenta_consumo (id, empresa_id),
  CONSTRAINT cuenta_cerrada_sin_consumo_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES sucursal (id, empresa_id)
);
CREATE INDEX cuenta_cerrada_sin_consumo_jornada_ix ON cuenta_cerrada_sin_consumo (empresa_id, sucursal_id, jornada);

CREATE FUNCTION cuenta_cerrada_sin_consumo_al_insertar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_cuenta record;
BEGIN
  SELECT c.sucursal_id, c.estado, c.total_provisorio INTO v_cuenta
    FROM cuenta_consumo c
   WHERE c.id = NEW.cuenta_id AND c.empresa_id = NEW.empresa_id
     FOR UPDATE;
  IF NOT FOUND OR v_cuenta.estado <> 'ABIERTA' OR v_cuenta.sucursal_id <> NEW.sucursal_id
     OR EXISTS (SELECT 1 FROM ticket t WHERE t.cuenta_id = NEW.cuenta_id AND t.empresa_id = NEW.empresa_id) THEN
    RAISE EXCEPTION 'solo se cierra sin consumo una cuenta abierta y sin ticket, de su sucursal'
      USING ERRCODE = '23514', CONSTRAINT = 'cuenta_cerrada_sin_consumo_cuenta_abierta';
  END IF;
  IF v_cuenta.total_provisorio <> NEW.importe THEN
    RAISE EXCEPTION 'el importe no es el total de la cuenta'
      USING ERRCODE = '23514', CONSTRAINT = 'cuenta_cerrada_sin_consumo_importe_real';
  END IF;
  NEW.jornada := fecha_de_negocio_de(NEW.empresa_id, NEW.sucursal_id, NEW.cerrada_en);
  RETURN NEW;
END
$$;
CREATE TRIGGER cuenta_cerrada_sin_consumo_alta BEFORE INSERT ON cuenta_cerrada_sin_consumo
  FOR EACH ROW EXECUTE FUNCTION cuenta_cerrada_sin_consumo_al_insertar();

CREATE FUNCTION cuenta_cerrada_sin_consumo_quedo_anulada() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM cuenta_consumo c
                  WHERE c.id = NEW.cuenta_id AND c.empresa_id = NEW.empresa_id AND c.estado = 'ANULADA') THEN
    RAISE EXCEPTION 'la cuenta cerrada sin consumo queda anulada'
      USING ERRCODE = '23514', CONSTRAINT = 'cuenta_cerrada_sin_consumo_anulada';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER cuenta_cerrada_sin_consumo_anulada AFTER INSERT ON cuenta_cerrada_sin_consumo
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION cuenta_cerrada_sin_consumo_quedo_anulada();

CREATE TRIGGER cuenta_cerrada_sin_consumo_solo_insercion BEFORE UPDATE OR DELETE ON cuenta_cerrada_sin_consumo
  FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER cuenta_cerrada_sin_consumo_sin_truncate BEFORE TRUNCATE ON cuenta_cerrada_sin_consumo
  FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

REVOKE ALL ON cuenta_cerrada_sin_consumo FROM PUBLIC;
GRANT SELECT ON cuenta_cerrada_sin_consumo TO pedernal_app;
GRANT INSERT (empresa_id, sucursal_id, cuenta_id, moneda, importe, motivo, cerrada_por, cerrada_en) ON cuenta_cerrada_sin_consumo TO pedernal_app;
ALTER TABLE cuenta_cerrada_sin_consumo ENABLE ROW LEVEL SECURITY;
ALTER TABLE cuenta_cerrada_sin_consumo FORCE ROW LEVEL SECURITY;
CREATE POLICY cuenta_cerrada_sin_consumo_app_leer ON cuenta_cerrada_sin_consumo FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY cuenta_cerrada_sin_consumo_app_alta ON cuenta_cerrada_sin_consumo FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND cerrada_por = (SELECT app_persona_id()));
