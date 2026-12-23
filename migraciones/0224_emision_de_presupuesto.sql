-- 0224_emision_de_presupuesto: el PDF FIRMADO de un presupuesto (Organismos, P4b; plan aprobado por Padre el 23/12/2026). Solo agrega: una tabla, sus disparadores y un disparador sobre
-- `presupuesto` (0218); no toca filas ni funciones existentes.
--
-- Modelo: una emisión por presupuesto, de solo inserción: la revisión firmada, la versión de la plantilla usada (0223), lo impreso del membrete tal como se leyó (razón social, CUIT, domicilio, contacto y logo; DEC-VEN-126), el tamaño, la huella y la clave del objeto del PDF, quién y cuándo. El PDF
-- no se rehace: cambiar la plantilla o los precios no lo altera. La base impide «enviado sin PDF» y «PDF sin envío».
-- Reversión: `migraciones/reversiones/0224_revertir_emision_de_presupuesto.sql` (FRENA con filas).
DO $$
BEGIN
  IF to_regclass('public.presupuesto') IS NULL OR to_regclass('public.plantilla_de_presupuesto') IS NULL THEN
    RAISE EXCEPTION '0224 necesita 0218 y 0223 aplicadas antes' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE emision_de_presupuesto (
  id               uuid NOT NULL DEFAULT uuidv7(),    -- uno nuevo por intento: es parte de la clave del PDF
  empresa_id       uuid NOT NULL,
  sucursal_id      uuid NOT NULL,
  presupuesto_id   uuid NOT NULL,
  revision         integer NOT NULL,
  plantilla_id     uuid NOT NULL,
  razon_social     text NOT NULL,
  cuit             text NOT NULL,
  domicilio        text NOT NULL,
  telefono         text,
  correo           text,
  web              text,
  logo_url         text,
  tamano_en_bytes  integer NOT NULL,
  huella_sha256    text NOT NULL,
  clave_del_objeto text NOT NULL,
  firmada_por      uuid NOT NULL REFERENCES persona (id),
  firmada_en       timestamptz NOT NULL,              -- el `ahora` de la aplicación
  CONSTRAINT emision_de_presupuesto_pkey PRIMARY KEY (id),
  CONSTRAINT emision_de_presupuesto_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT emision_de_presupuesto_una_uk UNIQUE (empresa_id, presupuesto_id),     -- una sola emisión por presupuesto
  CONSTRAINT emision_de_presupuesto_presupuesto_fkey FOREIGN KEY (presupuesto_id, empresa_id, sucursal_id) REFERENCES presupuesto (id, empresa_id, sucursal_id),
  CONSTRAINT emision_de_presupuesto_plantilla_fkey FOREIGN KEY (plantilla_id, empresa_id) REFERENCES plantilla_de_presupuesto (id, empresa_id),
  CONSTRAINT emision_de_presupuesto_membrete_ck CHECK (
    char_length(razon_social) BETWEEN 1 AND 200 AND cuit ~ '^[0-9]{11}$' AND char_length(domicilio) BETWEEN 1 AND 400
    AND (telefono IS NULL OR char_length(telefono) BETWEEN 1 AND 40) AND (correo IS NULL OR char_length(correo) BETWEEN 1 AND 254)
    AND (web IS NULL OR char_length(web) BETWEEN 1 AND 200) AND (logo_url IS NULL OR (char_length(logo_url) <= 400 AND logo_url ~ '^https://[[:graph:]]+$'))),
  CONSTRAINT emision_de_presupuesto_tamano_ck CHECK (tamano_en_bytes BETWEEN 1 AND 10485760),
  CONSTRAINT emision_de_presupuesto_huella_ck CHECK (huella_sha256 ~ '^[0-9a-f]{64}$'),
  CONSTRAINT emision_de_presupuesto_clave_ck CHECK (clave_del_objeto = 'archivos/' || empresa_id::text || '/' || id::text)
);

CREATE FUNCTION emision_de_presupuesto_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_estado text;
  v_revision integer;
BEGIN
  IF NEW.firmada_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'firma la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_persona_del_contexto';
  END IF;
  SELECT p.estado, p.revision INTO v_estado, v_revision FROM public.presupuesto p WHERE p.id = NEW.presupuesto_id AND p.empresa_id = NEW.empresa_id FOR UPDATE;
  IF v_estado IS DISTINCT FROM 'BORRADOR' OR v_revision IS DISTINCT FROM NEW.revision THEN
    RAISE EXCEPTION 'se firma la revisión vigente de un borrador' USING ERRCODE = '23514', CONSTRAINT = 'emision_de_la_revision_vigente';
  END IF;
  RETURN NEW;
END
$$;

-- No se pasa a ENVIADO sin PDF firmado de esa revisión (la emisión se inserta antes, en la misma transacción).
CREATE FUNCTION presupuesto_exigir_emision() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.estado = 'ENVIADO' AND OLD.estado <> 'ENVIADO' AND NOT EXISTS (
    SELECT 1 FROM public.emision_de_presupuesto e WHERE e.empresa_id = NEW.empresa_id AND e.presupuesto_id = NEW.id AND e.revision = NEW.revision) THEN
    RAISE EXCEPTION 'no se envía un presupuesto sin su PDF firmado' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_envio_sin_emision';
  END IF;
  RETURN NEW;
END
$$;
-- Si quedó una emisión, al terminar la transacción el presupuesto tiene que estar enviado (no existe «firmado sin enviar»).
CREATE FUNCTION emision_de_presupuesto_verificar_envio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF EXISTS (SELECT 1 FROM public.presupuesto p WHERE p.id = NEW.presupuesto_id AND p.empresa_id = NEW.empresa_id AND p.enviado_en IS NULL) THEN
    RAISE EXCEPTION 'la emisión y el envío van en la misma transacción' USING ERRCODE = '23514', CONSTRAINT = TG_NAME;
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER emision_de_presupuesto_alta BEFORE INSERT ON emision_de_presupuesto FOR EACH ROW EXECUTE FUNCTION emision_de_presupuesto_validar_alta();
CREATE CONSTRAINT TRIGGER emision_de_presupuesto_con_envio AFTER INSERT ON emision_de_presupuesto DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION emision_de_presupuesto_verificar_envio();
CREATE TRIGGER emision_de_presupuesto_solo_insercion BEFORE UPDATE ON emision_de_presupuesto FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER emision_de_presupuesto_sin_borrado BEFORE DELETE ON emision_de_presupuesto FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER emision_de_presupuesto_sin_truncate BEFORE TRUNCATE ON emision_de_presupuesto FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER presupuesto_envio_con_emision BEFORE UPDATE ON presupuesto FOR EACH ROW EXECUTE FUNCTION presupuesto_exigir_emision();

REVOKE ALL ON emision_de_presupuesto FROM PUBLIC;
GRANT SELECT ON emision_de_presupuesto TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, presupuesto_id, revision, plantilla_id, razon_social, cuit, domicilio, telefono, correo, web, logo_url, tamano_en_bytes, huella_sha256, clave_del_objeto, firmada_por, firmada_en) ON emision_de_presupuesto TO pedernal_app;
ALTER TABLE emision_de_presupuesto ENABLE ROW LEVEL SECURITY;
ALTER TABLE emision_de_presupuesto FORCE ROW LEVEL SECURITY;
CREATE POLICY emision_de_presupuesto_app_leer ON emision_de_presupuesto FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY emision_de_presupuesto_app_alta ON emision_de_presupuesto FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
