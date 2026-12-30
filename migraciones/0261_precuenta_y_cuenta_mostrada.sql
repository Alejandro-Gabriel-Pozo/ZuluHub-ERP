-- 0261_precuenta_y_cuenta_mostrada: la PRECUENTA imprimible y el hecho «cuenta mostrada» (dueño, 25/12/2026, plan B). Número PROVISORIO (rango 0260-0269): se renumera al entrar a `main`.
--
-- QUÉ HACE (solo agrega: dos tablas, sus disparadores, permisos y políticas, y AMPLÍA la lista de documentos imprimibles; no toca ninguna fila).
--  `precuenta`: la foto de cada impresión (quién, cuándo, total, lo pagado y el papel). Una fila por clic (`precuenta_clave_uk`); numeradas por cuenta (`precuenta_numero_uk`): la segunda sale «Reimpresión».
--  `cuenta_mostrada`: la PRIMERA vez que una cuenta se vio, por origen (PANTALLA, IMPRESION, COBRO). Una fila por (cuenta, origen): no se pisa. Al dividir o unir, la cuenta destino la HEREDA.
--  Las dos son solo inserción; la jornada la pone la base.
--  `trabajo_de_impresion.documento_tipo` admite además 'PRECUENTA' (compatible hacia atrás: todo lo que valía sigue valiendo).

CREATE TABLE precuenta (
  id             uuid NOT NULL DEFAULT uuidv7(),
  empresa_id     uuid NOT NULL REFERENCES empresa (id),
  sucursal_id    uuid NOT NULL,
  cuenta_id      uuid NOT NULL,
  numero         integer NOT NULL CONSTRAINT precuenta_numero_ck CHECK (numero >= 1),
  jornada        date NOT NULL,
  moneda         text NOT NULL DEFAULT 'ARS' CONSTRAINT precuenta_moneda_ck CHECK (moneda = 'ARS'),
  total          numeric(18,2) NOT NULL CONSTRAINT precuenta_total_ck CHECK (total >= 0 AND total < 1000000000),
  pagado         numeric(18,2) NOT NULL CONSTRAINT precuenta_pagado_ck CHECK (pagado >= 0 AND pagado <= total),
  huella         text NOT NULL CONSTRAINT precuenta_huella_ck CHECK (huella ~ '^[0-9a-f]{64}$'),
  foto           jsonb NOT NULL CONSTRAINT precuenta_foto_ck CHECK (jsonb_typeof(foto) = 'object' AND octet_length(foto::text) <= 200000),
  clave          text NOT NULL CONSTRAINT precuenta_clave_ck CHECK (clave ~ '^[A-Za-z0-9_-]{16,128}$'),
  solicitada_por uuid NOT NULL REFERENCES persona (id),
  solicitada_en  timestamptz NOT NULL,
  creado_en      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT precuenta_pkey PRIMARY KEY (id),
  CONSTRAINT precuenta_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT precuenta_clave_uk UNIQUE (empresa_id, clave),
  CONSTRAINT precuenta_numero_uk UNIQUE (empresa_id, cuenta_id, numero),
  CONSTRAINT precuenta_cuenta_fkey FOREIGN KEY (cuenta_id, empresa_id) REFERENCES cuenta_consumo (id, empresa_id),
  CONSTRAINT precuenta_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES sucursal (id, empresa_id)
);
CREATE INDEX precuenta_jornada_ix ON precuenta (empresa_id, sucursal_id, jornada);

CREATE TABLE cuenta_mostrada (
  empresa_id   uuid NOT NULL REFERENCES empresa (id),
  cuenta_id    uuid NOT NULL,
  origen       text NOT NULL CONSTRAINT cuenta_mostrada_origen_ck CHECK (origen IN ('PANTALLA', 'IMPRESION', 'COBRO')),
  sucursal_id  uuid NOT NULL,
  jornada      date NOT NULL,
  mostrada_por uuid NOT NULL REFERENCES persona (id),
  mostrada_en  timestamptz NOT NULL,
  heredada_de  uuid,                                                   -- la cuenta de la que viene al dividir o unir
  creado_en    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cuenta_mostrada_pkey PRIMARY KEY (empresa_id, cuenta_id, origen),
  CONSTRAINT cuenta_mostrada_cuenta_fkey FOREIGN KEY (cuenta_id, empresa_id) REFERENCES cuenta_consumo (id, empresa_id),
  CONSTRAINT cuenta_mostrada_heredada_fkey FOREIGN KEY (heredada_de, empresa_id) REFERENCES cuenta_consumo (id, empresa_id),
  CONSTRAINT cuenta_mostrada_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES sucursal (id, empresa_id)
);
CREATE INDEX cuenta_mostrada_jornada_ix ON cuenta_mostrada (empresa_id, sucursal_id, jornada);

CREATE FUNCTION precuenta_al_insertar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM cuenta_consumo c WHERE c.id = NEW.cuenta_id AND c.empresa_id = NEW.empresa_id AND c.sucursal_id = NEW.sucursal_id) THEN
    RAISE EXCEPTION 'la precuenta es de la sucursal de su cuenta' USING ERRCODE = '23514', CONSTRAINT = 'precuenta_de_su_sucursal';
  END IF;
  NEW.jornada := fecha_de_negocio_de(NEW.empresa_id, NEW.sucursal_id, NEW.solicitada_en);
  RETURN NEW;
END
$$;
CREATE TRIGGER precuenta_alta BEFORE INSERT ON precuenta FOR EACH ROW EXECUTE FUNCTION precuenta_al_insertar();

CREATE FUNCTION cuenta_mostrada_al_insertar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM cuenta_consumo c WHERE c.id = NEW.cuenta_id AND c.empresa_id = NEW.empresa_id AND c.sucursal_id = NEW.sucursal_id) THEN
    RAISE EXCEPTION 'la marca es de la sucursal de su cuenta' USING ERRCODE = '23514', CONSTRAINT = 'cuenta_mostrada_de_su_sucursal';
  END IF;
  -- Heredada: tiene que copiar una marca que existe (mismo origen, quién y cuándo). Nadie inventa una a nombre de otro.
  IF NEW.heredada_de IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM cuenta_mostrada m WHERE m.empresa_id = NEW.empresa_id AND m.cuenta_id = NEW.heredada_de AND m.origen = NEW.origen
                                      AND m.mostrada_por = NEW.mostrada_por AND m.mostrada_en = NEW.mostrada_en
  ) THEN
    RAISE EXCEPTION 'una marca heredada copia una que existe' USING ERRCODE = '23514', CONSTRAINT = 'cuenta_mostrada_herencia_invalida';
  END IF;
  IF NEW.heredada_de IS NULL AND current_user = 'pedernal_app' AND NEW.mostrada_por IS DISTINCT FROM app_persona_id() THEN
    RAISE EXCEPTION 'la marca es de quien la registra' USING ERRCODE = '23514', CONSTRAINT = 'cuenta_mostrada_de_quien_la_registra';
  END IF;
  NEW.jornada := fecha_de_negocio_de(NEW.empresa_id, NEW.sucursal_id, NEW.mostrada_en);
  RETURN NEW;
END
$$;
CREATE TRIGGER cuenta_mostrada_alta BEFORE INSERT ON cuenta_mostrada FOR EACH ROW EXECUTE FUNCTION cuenta_mostrada_al_insertar();

CREATE TRIGGER precuenta_solo_insercion BEFORE UPDATE OR DELETE ON precuenta FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER precuenta_sin_truncate BEFORE TRUNCATE ON precuenta FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER cuenta_mostrada_solo_insercion BEFORE UPDATE OR DELETE ON cuenta_mostrada FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER cuenta_mostrada_sin_truncate BEFORE TRUNCATE ON cuenta_mostrada FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

REVOKE ALL ON precuenta, cuenta_mostrada FROM PUBLIC;
GRANT SELECT ON precuenta, cuenta_mostrada TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, cuenta_id, numero, moneda, total, pagado, huella, foto, clave, solicitada_por, solicitada_en) ON precuenta TO pedernal_app;
GRANT INSERT (empresa_id, cuenta_id, origen, sucursal_id, mostrada_por, mostrada_en, heredada_de) ON cuenta_mostrada TO pedernal_app;
ALTER TABLE precuenta ENABLE ROW LEVEL SECURITY;
ALTER TABLE precuenta FORCE ROW LEVEL SECURITY;
ALTER TABLE cuenta_mostrada ENABLE ROW LEVEL SECURITY;
ALTER TABLE cuenta_mostrada FORCE ROW LEVEL SECURITY;
CREATE POLICY precuenta_app_leer ON precuenta FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY precuenta_app_alta ON precuenta FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND solicitada_por = (SELECT app_persona_id()));
CREATE POLICY cuenta_mostrada_app_leer ON cuenta_mostrada FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY cuenta_mostrada_app_alta ON cuenta_mostrada FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));

ALTER TABLE trabajo_de_impresion DROP CONSTRAINT trabajo_imp_tipo_ck;
ALTER TABLE trabajo_de_impresion ADD CONSTRAINT trabajo_imp_tipo_ck CHECK (documento_tipo IN ('COMANDA', 'ANULACION', 'TICKET', 'PRECUENTA'));
