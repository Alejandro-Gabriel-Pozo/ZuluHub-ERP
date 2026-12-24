-- 0225_referencia_de_presupuesto: la ORDEN DE COMPRA y el EXPEDIENTE de un presupuesto (Organismos, P6; DEC-VEN-129). No son un texto escrito: son un archivo adjunto o una confirmación de que están.
-- Solo agrega: una tabla y sus disparadores; no toca tablas ni filas existentes.
--
-- Modelo: solo inserción, una cadena por (presupuesto, clase) numerada de 1 en adelante; rige la de número más alto. «Quitar» es una fila SIN_CARGAR: el archivo anterior queda en el historial. No
-- depende de que el presupuesto se haya firmado ni enviado: se admite en BORRADOR, ENVIADO y ACEPTADO. El archivo vive en el almacén privado; la base guarda qué es, su tamaño, su huella y la clave.
-- Reversión: `migraciones/reversiones/0225_revertir_referencia_de_presupuesto.sql` (FRENA con filas).
DO $$
BEGIN
  IF to_regclass('public.presupuesto') IS NULL OR to_regprocedure('public.solo_insercion()') IS NULL OR to_regprocedure('public.sin_borrado()') IS NULL
     OR to_regprocedure('public.app_persona_id()') IS NULL THEN
    RAISE EXCEPTION '0225 necesita 0001 y 0218 aplicadas antes' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE referencia_de_presupuesto (
  id                uuid NOT NULL DEFAULT uuidv7(),   -- lo manda la app: idempotencia, y parte de la clave del archivo
  empresa_id        uuid NOT NULL,
  sucursal_id       uuid NOT NULL,
  presupuesto_id    uuid NOT NULL,
  clase             text NOT NULL,
  numero            integer NOT NULL,
  situacion         text NOT NULL,
  revision          integer NOT NULL,                 -- la del presupuesto cuando se registró
  tipo_de_contenido text,
  tamano_en_bytes   integer,
  huella_sha256     text,
  clave_del_objeto  text,
  registrada_por    uuid NOT NULL REFERENCES persona (id),
  registrada_en     timestamptz NOT NULL,             -- el `ahora` de la aplicación
  CONSTRAINT referencia_de_presupuesto_pkey PRIMARY KEY (id),
  CONSTRAINT referencia_de_presupuesto_cadena_uk UNIQUE (empresa_id, presupuesto_id, clase, numero),  -- dos a la vez: entra una
  CONSTRAINT referencia_de_presupuesto_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT referencia_de_presupuesto_presupuesto_fkey FOREIGN KEY (presupuesto_id, empresa_id, sucursal_id) REFERENCES presupuesto (id, empresa_id, sucursal_id),
  CONSTRAINT referencia_de_presupuesto_clase_ck CHECK (clase IN ('ORDEN_DE_COMPRA', 'EXPEDIENTE')),
  CONSTRAINT referencia_de_presupuesto_situacion_ck CHECK (situacion IN ('ARCHIVO', 'CONFIRMADA', 'SIN_CARGAR')),
  CONSTRAINT referencia_de_presupuesto_numero_ck CHECK (numero BETWEEN 1 AND 100000),
  -- Con archivo están los cuatro datos; sin archivo, ninguno.
  CONSTRAINT referencia_de_presupuesto_archivo_ck CHECK (
    num_nonnulls(tipo_de_contenido, tamano_en_bytes, huella_sha256, clave_del_objeto) = CASE situacion WHEN 'ARCHIVO' THEN 4 ELSE 0 END),
  CONSTRAINT referencia_de_presupuesto_tipo_ck CHECK (tipo_de_contenido IN ('application/pdf', 'image/png', 'image/jpeg')),
  CONSTRAINT referencia_de_presupuesto_tamano_ck CHECK (tamano_en_bytes BETWEEN 1 AND 10485760),
  CONSTRAINT referencia_de_presupuesto_huella_ck CHECK (huella_sha256 ~ '^[0-9a-f]{64}$'),
  CONSTRAINT referencia_de_presupuesto_clave_ck CHECK (clave_del_objeto = 'archivos/' || empresa_id::text || '/' || id::text)
);

CREATE FUNCTION referencia_de_presupuesto_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_estado text;
  v_revision integer;
BEGIN
  IF NEW.registrada_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'lo registra la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_persona_del_contexto';
  END IF;
  SELECT p.estado, p.revision INTO v_estado, v_revision FROM public.presupuesto p WHERE p.id = NEW.presupuesto_id AND p.empresa_id = NEW.empresa_id FOR UPDATE;
  IF v_estado IS NULL OR v_estado NOT IN ('BORRADOR', 'ENVIADO', 'ACEPTADO') OR v_revision IS DISTINCT FROM NEW.revision THEN
    RAISE EXCEPTION 'se carga en la revisión vigente de un presupuesto en borrador, enviado o aceptado' USING ERRCODE = '23514', CONSTRAINT = 'referencia_en_estado_que_la_admite';
  END IF;
  IF NEW.numero <> (SELECT COALESCE(max(r.numero), 0) + 1 FROM public.referencia_de_presupuesto r WHERE r.empresa_id = NEW.empresa_id AND r.presupuesto_id = NEW.presupuesto_id AND r.clase = NEW.clase) THEN
    RAISE EXCEPTION 'el número es el siguiente al vigente' USING ERRCODE = '23514', CONSTRAINT = 'referencia_numero_correlativo';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER referencia_de_presupuesto_alta BEFORE INSERT ON referencia_de_presupuesto FOR EACH ROW EXECUTE FUNCTION referencia_de_presupuesto_validar_alta();
CREATE TRIGGER referencia_de_presupuesto_solo_insercion BEFORE UPDATE ON referencia_de_presupuesto FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER referencia_de_presupuesto_sin_borrado BEFORE DELETE ON referencia_de_presupuesto FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER referencia_de_presupuesto_sin_truncate BEFORE TRUNCATE ON referencia_de_presupuesto FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

REVOKE ALL ON referencia_de_presupuesto FROM PUBLIC;
GRANT SELECT ON referencia_de_presupuesto TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, presupuesto_id, clase, numero, situacion, revision, tipo_de_contenido, tamano_en_bytes, huella_sha256, clave_del_objeto, registrada_por, registrada_en) ON referencia_de_presupuesto TO pedernal_app;
ALTER TABLE referencia_de_presupuesto ENABLE ROW LEVEL SECURITY;
ALTER TABLE referencia_de_presupuesto FORCE ROW LEVEL SECURITY;
CREATE POLICY referencia_de_presupuesto_app_leer ON referencia_de_presupuesto FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY referencia_de_presupuesto_app_alta ON referencia_de_presupuesto FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
