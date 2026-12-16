-- 0192_adjuntos_de_compras (adjuntos de facturas y de comprobantes de pago de Compras; revisión de Padre pendiente). ADITIVA: dos tablas nuevas, ninguna columna ni función existente se toca.
-- Archivos (factura o comprobante de pago) guardados en R2: acá solo los METADATOS. El archivo vive en el bucket; la base dice cuál es y de quién.
--  * Solo inserción: nada se borra ni se edita. Un adjunto se ANULA con una fila espejo (anula_a + motivo), como pago_a_proveedor (0133).
--  * Tope por archivo: 10 MB (CHECK, decisión del dueño P4=B). Nombre del archivo: 140 caracteres, lista de permitidos de `texto_de_catalogo_valido`. Tope por objetivo: 10 adjuntos VIVOS (SUPUESTO, ver pregunta 2), impuesto por trigger bajo bloqueo asesor.
--  * Idempotencia: subida_de_archivo (empresa, clave) única; archivo_adjunto.subida_id única => confirmar dos veces la misma subida no duplica.
--  * Aislamiento: empresa_id en todo; FK compuestas; RLS activa y forzada; solo SELECT/INSERT por columna a pedernal_app; sin DELETE/TRUNCATE (triggers).
--  * UUID v7 (regla 13/12/2026). Persona = la del contexto firmado. Auditoría: la escribe el caso de uso en la misma transacción.
--  * DEPENDE de 0001 (solo_insercion), 0007 (empresa_operable), 0025 (texto_de_catalogo_valido), 0129 (comprobante_de_proveedor), 0133 (pago_a_proveedor); se comprueba al empezar.
DO $$
BEGIN
  IF to_regclass('public.comprobante_de_proveedor') IS NULL OR to_regclass('public.pago_a_proveedor') IS NULL
     OR to_regprocedure('public.app_persona_id()') IS NULL OR to_regprocedure('public.app_empresa_id()') IS NULL
     OR to_regprocedure('public.solo_insercion()') IS NULL OR to_regprocedure('public.empresa_operable(uuid)') IS NULL
     OR to_regprocedure('public.texto_de_catalogo_valido(text, integer)') IS NULL THEN
    RAISE EXCEPTION 'los adjuntos requieren 0001, 0007, 0025, 0129 y 0133 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.subida_de_archivo') IS NOT NULL OR to_regclass('public.archivo_adjunto') IS NOT NULL THEN
    RAISE EXCEPTION 'los adjuntos nacen en 0192: alguna de sus tablas ya existe' USING ERRCODE = '55000';
  END IF;
END
$$;

-- 1. La subida pedida (antes de que el archivo exista en su lugar definitivo). Solo inserción.
CREATE TABLE subida_de_archivo (
  id                 uuid NOT NULL DEFAULT uuidv7(),
  empresa_id         uuid NOT NULL REFERENCES empresa (id),
  comprobante_id     uuid,
  pago_id            uuid,
  nombre_original    text NOT NULL CONSTRAINT subida_nombre_ck CHECK (texto_de_catalogo_valido(nombre_original, 140)),
  tipo_de_contenido  text NOT NULL CONSTRAINT subida_tipo_ck CHECK (tipo_de_contenido IN ('application/pdf', 'image/jpeg', 'image/png')),
  tamano_declarado   bigint NOT NULL CONSTRAINT subida_tamano_ck CHECK (tamano_declarado BETWEEN 1 AND 10485760),
  huella_sha256      text NOT NULL CONSTRAINT subida_huella_ck CHECK (huella_sha256 ~ '^[0-9a-f]{64}$'),
  -- Aislamiento por la base: la clave del objeto lleva la empresa y el id de la propia fila; una clave de otra empresa no entra aunque falle el código.
  clave_pendiente    text NOT NULL CONSTRAINT subida_clave_pendiente_ck CHECK (clave_pendiente = 'pendientes/' || empresa_id::text || '/' || id::text),
  clave_idempotencia text NOT NULL CONSTRAINT subida_clave_ck CHECK (clave_idempotencia ~ '^[A-Za-z0-9_-]{16,128}$'),
  creada_en          timestamptz NOT NULL DEFAULT now(),
  creada_por         uuid NOT NULL REFERENCES persona (id),
  CONSTRAINT subida_de_archivo_pkey PRIMARY KEY (id),
  CONSTRAINT subida_de_archivo_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT subida_de_archivo_clave_uk UNIQUE (empresa_id, clave_idempotencia),
  CONSTRAINT subida_de_archivo_objetivo_ck CHECK ((comprobante_id IS NULL) <> (pago_id IS NULL)),
  CONSTRAINT subida_de_archivo_comprobante_fkey FOREIGN KEY (comprobante_id, empresa_id) REFERENCES comprobante_de_proveedor (id, empresa_id),
  CONSTRAINT subida_de_archivo_pago_fkey FOREIGN KEY (pago_id, empresa_id) REFERENCES pago_a_proveedor (id, empresa_id)
);

-- 2. El adjunto confirmado (objeto ya verificado y copiado a su lugar definitivo). Solo inserción; se anula con un espejo.
CREATE TABLE archivo_adjunto (
  id                  uuid NOT NULL DEFAULT uuidv7(),
  empresa_id          uuid NOT NULL REFERENCES empresa (id),
  subida_id           uuid,
  comprobante_id      uuid,
  pago_id             uuid,
  nombre_original     text NOT NULL CONSTRAINT adjunto_nombre_ck CHECK (texto_de_catalogo_valido(nombre_original, 140)),
  tipo_de_contenido   text NOT NULL CONSTRAINT adjunto_tipo_ck CHECK (tipo_de_contenido IN ('application/pdf', 'image/jpeg', 'image/png')),
  tamano_en_bytes     bigint NOT NULL CONSTRAINT adjunto_tamano_ck CHECK (tamano_en_bytes BETWEEN 1 AND 10485760),
  huella_sha256       text NOT NULL CONSTRAINT adjunto_huella_ck CHECK (huella_sha256 ~ '^[0-9a-f]{64}$'),
  -- El original: `archivos/<empresa>/<id>`. El espejo repite la clave de su original (la compara el disparador).
  clave_del_objeto    text NOT NULL CONSTRAINT adjunto_clave_ck CHECK (anula_a IS NOT NULL OR clave_del_objeto = 'archivos/' || empresa_id::text || '/' || id::text),
  anula_a             uuid,
  motivo_de_anulacion text CONSTRAINT adjunto_motivo_ck CHECK (motivo_de_anulacion IS NULL OR texto_de_catalogo_valido(motivo_de_anulacion, 500)),
  registrado_en       timestamptz NOT NULL DEFAULT now(),
  registrado_por      uuid NOT NULL REFERENCES persona (id),
  CONSTRAINT archivo_adjunto_pkey PRIMARY KEY (id),
  CONSTRAINT archivo_adjunto_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT archivo_adjunto_subida_uk UNIQUE (empresa_id, subida_id),
  CONSTRAINT archivo_adjunto_anula_uk UNIQUE (empresa_id, anula_a),
  CONSTRAINT archivo_adjunto_objetivo_ck CHECK ((comprobante_id IS NULL) <> (pago_id IS NULL)),
  CONSTRAINT archivo_adjunto_espejo_ck CHECK ((anula_a IS NULL) = (motivo_de_anulacion IS NULL) AND anula_a IS DISTINCT FROM id),
  -- El original nace de una subida; el espejo no (copia los datos del original).
  CONSTRAINT archivo_adjunto_subida_ck CHECK ((anula_a IS NULL) = (subida_id IS NOT NULL)),
  CONSTRAINT archivo_adjunto_subida_fkey FOREIGN KEY (subida_id, empresa_id) REFERENCES subida_de_archivo (id, empresa_id),
  CONSTRAINT archivo_adjunto_comprobante_fkey FOREIGN KEY (comprobante_id, empresa_id) REFERENCES comprobante_de_proveedor (id, empresa_id),
  CONSTRAINT archivo_adjunto_pago_fkey FOREIGN KEY (pago_id, empresa_id) REFERENCES pago_a_proveedor (id, empresa_id),
  -- El espejo anula un adjunto del MISMO objetivo (con NULL en una de las dos columnas la clave foránea no lo comprueba: lo cubre el disparador).
  CONSTRAINT archivo_adjunto_anula_fkey FOREIGN KEY (anula_a, empresa_id) REFERENCES archivo_adjunto (id, empresa_id)
);
CREATE INDEX archivo_adjunto_comprobante_ix ON archivo_adjunto (empresa_id, comprobante_id, registrado_en, id) WHERE comprobante_id IS NOT NULL;
CREATE INDEX archivo_adjunto_pago_ix ON archivo_adjunto (empresa_id, pago_id, registrado_en, id) WHERE pago_id IS NOT NULL;

-- 3. Invariantes que la base impone aunque el código se olvide.
CREATE FUNCTION archivo_adjunto_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_vivos integer;
  v_original public.archivo_adjunto%ROWTYPE;
  v_subida public.subida_de_archivo%ROWTYPE;
BEGIN
  IF NEW.registrado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el adjunto lo registra la persona del contexto' USING ERRCODE = '42501';
  END IF;
  -- Serializa las altas del MISMO objetivo: dos confirmaciones a la vez no pasan el tope juntas.
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.empresa_id::text || ':' || COALESCE(NEW.comprobante_id, NEW.pago_id)::text, 0));
  IF NEW.anula_a IS NULL THEN
    SELECT * INTO v_subida FROM public.subida_de_archivo WHERE id = NEW.subida_id AND empresa_id = NEW.empresa_id;
    IF NOT FOUND OR v_subida.comprobante_id IS DISTINCT FROM NEW.comprobante_id OR v_subida.pago_id IS DISTINCT FROM NEW.pago_id
       OR v_subida.nombre_original IS DISTINCT FROM NEW.nombre_original OR v_subida.tipo_de_contenido IS DISTINCT FROM NEW.tipo_de_contenido
       OR v_subida.tamano_declarado IS DISTINCT FROM NEW.tamano_en_bytes OR v_subida.huella_sha256 IS DISTINCT FROM NEW.huella_sha256 THEN
      RAISE EXCEPTION 'el adjunto es lo que se pidió subir (mismo objetivo, nombre, tipo, tamaño y huella)' USING ERRCODE = '23514';
    END IF;
    SELECT count(*) INTO v_vivos FROM public.archivo_adjunto a
     WHERE a.empresa_id = NEW.empresa_id AND a.anula_a IS NULL
       AND a.comprobante_id IS NOT DISTINCT FROM NEW.comprobante_id AND a.pago_id IS NOT DISTINCT FROM NEW.pago_id
       AND NOT EXISTS (SELECT 1 FROM public.archivo_adjunto e WHERE e.empresa_id = a.empresa_id AND e.anula_a = a.id);
    IF v_vivos >= 10 THEN
      RAISE EXCEPTION 'el objetivo ya tiene 10 adjuntos vigentes' USING ERRCODE = '23514';
    END IF;
  ELSE
    SELECT * INTO v_original FROM public.archivo_adjunto WHERE id = NEW.anula_a AND empresa_id = NEW.empresa_id;
    IF NOT FOUND OR v_original.anula_a IS NOT NULL
       OR v_original.comprobante_id IS DISTINCT FROM NEW.comprobante_id OR v_original.pago_id IS DISTINCT FROM NEW.pago_id
       OR v_original.clave_del_objeto IS DISTINCT FROM NEW.clave_del_objeto OR v_original.nombre_original IS DISTINCT FROM NEW.nombre_original
       OR v_original.tipo_de_contenido IS DISTINCT FROM NEW.tipo_de_contenido OR v_original.tamano_en_bytes IS DISTINCT FROM NEW.tamano_en_bytes
       OR v_original.huella_sha256 IS DISTINCT FROM NEW.huella_sha256 OR EXISTS (SELECT 1 FROM public.archivo_adjunto e WHERE e.empresa_id = NEW.empresa_id AND e.anula_a = NEW.anula_a) THEN
      RAISE EXCEPTION 'el espejo anula un adjunto original del mismo objetivo' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
-- El espejo repite la clave del objeto del original: la única vale solo para los originales.
CREATE UNIQUE INDEX archivo_adjunto_clave_uk ON archivo_adjunto (empresa_id, clave_del_objeto) WHERE anula_a IS NULL;

CREATE TRIGGER archivo_adjunto_alta BEFORE INSERT ON archivo_adjunto FOR EACH ROW EXECUTE FUNCTION archivo_adjunto_validar_alta();
CREATE TRIGGER archivo_adjunto_solo_insercion BEFORE UPDATE OR DELETE ON archivo_adjunto FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER archivo_adjunto_sin_truncate BEFORE TRUNCATE ON archivo_adjunto FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER subida_solo_insercion BEFORE UPDATE OR DELETE ON subida_de_archivo FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER subida_sin_truncate BEFORE TRUNCATE ON subida_de_archivo FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

-- 4. Privilegios por columna (sin UPDATE ni DELETE) y RLS activa y forzada.
REVOKE ALL ON subida_de_archivo, archivo_adjunto FROM PUBLIC;
GRANT SELECT ON subida_de_archivo, archivo_adjunto TO pedernal_app;
GRANT INSERT (id, empresa_id, comprobante_id, pago_id, nombre_original, tipo_de_contenido, tamano_declarado, huella_sha256, clave_pendiente, clave_idempotencia, creada_por)
  ON subida_de_archivo TO pedernal_app;
GRANT INSERT (id, empresa_id, subida_id, comprobante_id, pago_id, nombre_original, tipo_de_contenido, tamano_en_bytes, huella_sha256, clave_del_objeto, anula_a, motivo_de_anulacion, registrado_por)
  ON archivo_adjunto TO pedernal_app;

ALTER TABLE subida_de_archivo ENABLE ROW LEVEL SECURITY;
ALTER TABLE subida_de_archivo FORCE ROW LEVEL SECURITY;
ALTER TABLE archivo_adjunto ENABLE ROW LEVEL SECURITY;
ALTER TABLE archivo_adjunto FORCE ROW LEVEL SECURITY;
CREATE POLICY subida_app_leer ON subida_de_archivo FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY subida_app_alta ON subida_de_archivo FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND creada_por IS NOT DISTINCT FROM (SELECT app_persona_id()));
CREATE POLICY adjunto_app_leer ON archivo_adjunto FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY adjunto_app_alta ON archivo_adjunto FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND registrado_por IS NOT DISTINCT FROM (SELECT app_persona_id()));

-- REVERSIÓN (script aparte, migraciones/reversiones/0192_revertir_adjuntos_de_compras.sql, mismo molde que 0191): FRENA (55000) si alguna tabla tiene filas
-- (son comprobantes de plata y no se descartan sin decisión del dueño); sin CASCADE; borra solo la fila 0192 de `migracion`. NOTA: los objetos en R2 NO los toca ninguna migración.
