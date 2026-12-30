-- 0260_anulacion_posterior: el registro de cada cosa que se anula DESPUÉS de haberla enviado a cocina o a la barra (dueño, 25/12/2026, plan B). Guarda lo que hoy no queda: el IMPORTE que dejó de cobrarse, qué pasó con el producto y quién autorizó.
-- Número PROVISORIO (rango 0260-0269): se renumera al entrar a `main`.
--
-- QUÉ HACE (solo agrega: una tabla nueva, sus disparadores, permisos y políticas; no toca ninguna fila ni ninguna restricción). Las anulaciones anteriores no se convierten: no tienen importe congelado ni destino.
--  Una fila por línea (`anulacion_posterior_linea_uk`): dos toques o dos personas a la vez dejan UNA.
--  Al insertar, la BASE exige que la línea sea de esa cuenta y esté ANULADA, y que la cuenta sea de esa sucursal; la jornada la pone la base.
--  Nadie autoriza lo propio (`anulacion_posterior_no_se_autoriza_solo_ck`).
--  Solo inserción: ni UPDATE, ni DELETE, ni TRUNCATE.

CREATE TABLE anulacion_posterior (
  id                      uuid NOT NULL DEFAULT uuidv7(),
  empresa_id              uuid NOT NULL REFERENCES empresa (id),
  sucursal_id             uuid NOT NULL,
  cuenta_id               uuid NOT NULL,
  linea_id                uuid NOT NULL,
  aviso_id                uuid,                                        -- el papel «no preparar»; NULL si fue la parte de un plato que se sigue haciendo
  jornada                 date NOT NULL,
  cantidad                numeric(18,4) NOT NULL CONSTRAINT anulacion_posterior_cantidad_ck CHECK (cantidad > 0 AND cantidad <= 9999),
  moneda                  text NOT NULL DEFAULT 'ARS' CONSTRAINT anulacion_posterior_moneda_ck CHECK (moneda = 'ARS'),
  importe                 numeric(18,2) NOT NULL CONSTRAINT anulacion_posterior_importe_ck CHECK (importe >= 0 AND importe < 1000000000),
  motivo                  text NOT NULL CONSTRAINT anulacion_posterior_motivo_ck CHECK (
                            motivo = btrim(motivo) AND char_length(motivo) BETWEEN 1 AND 500
                            AND motivo ~ '^[A-Za-zÀ-ÖØ-öø-ÿ0-9 .,;:!?¿¡()/%$#&''"°ºª+*_-]+$'),
  destino                 text NOT NULL CONSTRAINT anulacion_posterior_destino_ck CHECK (destino IN ('VOLVIO_O_NO_SE_PREPARO', 'SE_PERDIO', 'NO_APLICA')),
  movimiento_de_stock_id  uuid,                                        -- la salida por pérdida, si descontó
  anulada_por             uuid NOT NULL REFERENCES persona (id),
  anulada_en              timestamptz NOT NULL,
  requiere_autorizacion   boolean NOT NULL DEFAULT false,
  autorizada_por          uuid REFERENCES persona (id),
  autorizada_en           timestamptz,
  creado_en               timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT anulacion_posterior_pkey PRIMARY KEY (id),
  CONSTRAINT anulacion_posterior_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT anulacion_posterior_linea_uk UNIQUE (empresa_id, linea_id),
  CONSTRAINT anulacion_posterior_cuenta_fkey FOREIGN KEY (cuenta_id, empresa_id) REFERENCES cuenta_consumo (id, empresa_id),
  CONSTRAINT anulacion_posterior_linea_fkey FOREIGN KEY (linea_id, empresa_id) REFERENCES linea_cuenta (id, empresa_id),
  CONSTRAINT anulacion_posterior_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES sucursal (id, empresa_id),
  CONSTRAINT anulacion_posterior_aviso_fkey FOREIGN KEY (aviso_id, empresa_id) REFERENCES aviso_de_anulacion (id, empresa_id),
  CONSTRAINT anulacion_posterior_movimiento_fkey FOREIGN KEY (movimiento_de_stock_id, empresa_id) REFERENCES movimiento_de_stock (id, empresa_id),
  CONSTRAINT anulacion_posterior_movimiento_ck CHECK (movimiento_de_stock_id IS NULL OR destino = 'SE_PERDIO'),
  CONSTRAINT anulacion_posterior_autorizacion_ck CHECK ((autorizada_por IS NULL) = (autorizada_en IS NULL)),
  CONSTRAINT anulacion_posterior_no_se_autoriza_solo_ck CHECK (autorizada_por IS DISTINCT FROM anulada_por)
);
CREATE INDEX anulacion_posterior_jornada_ix ON anulacion_posterior (empresa_id, sucursal_id, jornada);

CREATE FUNCTION anulacion_posterior_al_insertar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM linea_cuenta l
                   JOIN cuenta_consumo c ON c.id = l.cuenta_id AND c.empresa_id = l.empresa_id
                  WHERE l.id = NEW.linea_id AND l.empresa_id = NEW.empresa_id AND l.cuenta_id = NEW.cuenta_id
                    AND l.estado = 'ANULADA' AND c.sucursal_id = NEW.sucursal_id) THEN
    RAISE EXCEPTION 'solo se registra la anulación de una línea anulada, de su cuenta y su sucursal'
      USING ERRCODE = '23514', CONSTRAINT = 'anulacion_posterior_linea_anulada';
  END IF;
  NEW.jornada := fecha_de_negocio_de(NEW.empresa_id, NEW.sucursal_id, NEW.anulada_en);
  RETURN NEW;
END
$$;
CREATE TRIGGER anulacion_posterior_alta BEFORE INSERT ON anulacion_posterior
  FOR EACH ROW EXECUTE FUNCTION anulacion_posterior_al_insertar();

CREATE TRIGGER anulacion_posterior_solo_insercion BEFORE UPDATE OR DELETE ON anulacion_posterior
  FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER anulacion_posterior_sin_truncate BEFORE TRUNCATE ON anulacion_posterior
  FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

REVOKE ALL ON anulacion_posterior FROM PUBLIC;
GRANT SELECT ON anulacion_posterior TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, cuenta_id, linea_id, aviso_id, cantidad, moneda, importe, motivo, destino, movimiento_de_stock_id, anulada_por, anulada_en) ON anulacion_posterior TO pedernal_app;
ALTER TABLE anulacion_posterior ENABLE ROW LEVEL SECURITY;
ALTER TABLE anulacion_posterior FORCE ROW LEVEL SECURITY;
CREATE POLICY anulacion_posterior_app_leer ON anulacion_posterior FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY anulacion_posterior_app_alta ON anulacion_posterior FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND anulada_por = (SELECT app_persona_id()));
