-- 0223_plantilla_de_presupuesto: la PLANTILLA del documento y el FIRMANTE de los presupuestos (Organismos, P4a; plan aceptado por Padre el 23/12/2026). Solo agrega: dos tablas, sus disparadores y el
-- piso de una acción. No toca tablas ni filas existentes.
--
-- Modelo: una plantilla POR EMPRESA, versionada y de solo inserción (rige la de número más alto): lo ya emitido (P4b) queda apuntando a la versión con que se firmó. Las imágenes (cabecera y firma)
-- viven en el almacén de archivos; la base guarda qué son, su tamaño y su huella, y la clave del objeto lleva la empresa.
-- Permiso: `presupuestos.configurar_documento` nace con piso SOLO_GERENTE (cierra por defecto: quien cambia el CBU impreso puede desviar cobros; SUPUESTO (DEC-VEN-126) a confirmar por el dueño).
--
-- Reglas: ninguna función SECURITY DEFINER; `search_path` fijo; nadie recibe UPDATE, DELETE ni TRUNCATE; RLS forzada; la persona es la del contexto firmado. Los textos repiten las primitivas.
-- Reversión: `migraciones/reversiones/0223_revertir_plantilla_de_presupuesto.sql` (FRENA con filas).
DO $$
BEGIN
  IF to_regclass('public.presupuesto') IS NULL OR to_regclass('public.piso_de_plataforma') IS NULL
     OR to_regprocedure('public.solo_insercion()') IS NULL OR to_regprocedure('public.sin_borrado()') IS NULL
     OR to_regprocedure('public.texto_de_catalogo_valido(text, integer)') IS NULL OR to_regprocedure('public.app_persona_id()') IS NULL THEN
    RAISE EXCEPTION '0223 necesita 0001, 0007, 0025, 0094 y 0218 aplicadas antes' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE archivo_de_presupuesto (
  id                uuid NOT NULL DEFAULT uuidv7(),   -- lo manda la app: idempotencia de la carga
  empresa_id        uuid NOT NULL,
  clase             text NOT NULL,
  tipo_de_contenido text NOT NULL,
  tamano_en_bytes   integer NOT NULL,
  huella_sha256     text NOT NULL,
  clave_del_objeto  text NOT NULL,
  cargado_por       uuid NOT NULL REFERENCES persona (id),
  cargado_en        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT archivo_de_presupuesto_pkey PRIMARY KEY (id),
  CONSTRAINT archivo_de_presupuesto_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT archivo_de_presupuesto_id_empresa_clase_uk UNIQUE (id, empresa_id, clase),
  CONSTRAINT archivo_de_presupuesto_contenido_uk UNIQUE (empresa_id, clase, huella_sha256),  -- la misma imagen dos veces es una fila
  CONSTRAINT archivo_de_presupuesto_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT archivo_de_presupuesto_clase_ck CHECK (clase IN ('CABECERA', 'FIRMA')),
  CONSTRAINT archivo_de_presupuesto_tipo_ck CHECK (tipo_de_contenido IN ('image/png', 'image/jpeg')),
  CONSTRAINT archivo_de_presupuesto_tamano_ck CHECK (tamano_en_bytes >= 1 AND tamano_en_bytes <= CASE clase WHEN 'FIRMA' THEN 307200 ELSE 1048576 END),
  CONSTRAINT archivo_de_presupuesto_huella_ck CHECK (huella_sha256 ~ '^[0-9a-f]{64}$'),
  CONSTRAINT archivo_de_presupuesto_clave_ck CHECK (clave_del_objeto = 'archivos/' || empresa_id::text || '/' || id::text)
);

-- Versiones: cada guardado es una fila nueva; rige la de número más alto. Nada se pisa ni se borra.
CREATE TABLE plantilla_de_presupuesto (
  id             uuid NOT NULL DEFAULT uuidv7(),      -- lo manda la app
  empresa_id     uuid NOT NULL,
  version        integer NOT NULL,
  razon_social   text NOT NULL,
  cuit           text NOT NULL,
  banco          text,
  tipo_de_cuenta text,
  cbu            text,
  alias          text,
  telefono       text,
  correo         text,
  web            text,
  direccion      text,
  firmante       text NOT NULL,
  cargo          text NOT NULL,
  cabecera_id    uuid,
  firma_id       uuid NOT NULL,
  clase_cabecera text NOT NULL GENERATED ALWAYS AS ('CABECERA') STORED,
  clase_firma    text NOT NULL GENERATED ALWAYS AS ('FIRMA') STORED,
  huella         text NOT NULL,                       -- del pedido: repetirlo no crea otra versión
  creada_por     uuid NOT NULL REFERENCES persona (id),
  creada_en      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT plantilla_de_presupuesto_pkey PRIMARY KEY (id),
  CONSTRAINT plantilla_de_presupuesto_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT plantilla_de_presupuesto_version_uk UNIQUE (empresa_id, version),   -- dos guardados a la vez: entra uno
  CONSTRAINT plantilla_de_presupuesto_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT plantilla_de_presupuesto_cabecera_fkey FOREIGN KEY (cabecera_id, empresa_id, clase_cabecera) REFERENCES archivo_de_presupuesto (id, empresa_id, clase),
  CONSTRAINT plantilla_de_presupuesto_firma_fkey FOREIGN KEY (firma_id, empresa_id, clase_firma) REFERENCES archivo_de_presupuesto (id, empresa_id, clase),
  CONSTRAINT plantilla_de_presupuesto_version_ck CHECK (version BETWEEN 1 AND 100000),
  CONSTRAINT plantilla_de_presupuesto_textos_ck CHECK (
    texto_de_catalogo_valido(razon_social, 200) AND texto_de_catalogo_valido(firmante, 100) AND texto_de_catalogo_valido(cargo, 100)
    AND (banco IS NULL OR texto_de_catalogo_valido(banco, 100)) AND (tipo_de_cuenta IS NULL OR texto_de_catalogo_valido(tipo_de_cuenta, 60))
    AND (direccion IS NULL OR texto_de_catalogo_valido(direccion, 200))),
  -- Teléfono, correo y web: la forma la deciden sus primitivas; acá, lista de PERMITIDOS (imprimibles) y los mismos topes que en la sucursal (0019).
  CONSTRAINT plantilla_de_presupuesto_telefono_ck CHECK (telefono = btrim(telefono) AND char_length(telefono) <= 40 AND telefono ~ '^[[:print:]]+$'),
  CONSTRAINT plantilla_de_presupuesto_correo_ck CHECK (correo = lower(btrim(correo)) AND char_length(correo) <= 254 AND correo ~ '^[[:graph:]]+@[[:graph:]]+$'),
  CONSTRAINT plantilla_de_presupuesto_web_ck CHECK (
    char_length(web) <= 200 AND web ~ '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z0-9]([a-z0-9-]*[a-z0-9])?(:[0-9]{1,5})?([/?#][[:graph:]]*)?$'),
  CONSTRAINT plantilla_de_presupuesto_cuit_ck CHECK (cuit ~ '^[0-9]{11}$'),       -- el dígito verificador lo controla el dominio
  CONSTRAINT plantilla_de_presupuesto_cbu_ck CHECK (cbu IS NULL OR cbu ~ '^[0-9]{22}$'),  -- ídem
  CONSTRAINT plantilla_de_presupuesto_alias_ck CHECK (alias IS NULL OR alias ~ '^[A-Za-z0-9.-]{6,20}$'),
  CONSTRAINT plantilla_de_presupuesto_huella_ck CHECK (huella ~ '^[0-9a-f]{64}$')
);

CREATE FUNCTION presupuesto_plantilla_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_persona uuid;
BEGIN
  v_persona := CASE TG_TABLE_NAME WHEN 'archivo_de_presupuesto' THEN (to_jsonb(NEW)->>'cargado_por')::uuid ELSE (to_jsonb(NEW)->>'creada_por')::uuid END;
  IF v_persona IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'lo registra la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_persona_del_contexto';
  END IF;
  IF TG_TABLE_NAME = 'plantilla_de_presupuesto' THEN
    IF NEW.version <> (SELECT COALESCE(max(p.version), 0) + 1 FROM public.plantilla_de_presupuesto p WHERE p.empresa_id = NEW.empresa_id) THEN
      RAISE EXCEPTION 'la versión de la plantilla es la siguiente a la vigente' USING ERRCODE = '23514', CONSTRAINT = 'plantilla_version_correlativa';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER archivo_de_presupuesto_alta BEFORE INSERT ON archivo_de_presupuesto FOR EACH ROW EXECUTE FUNCTION presupuesto_plantilla_validar_alta();
CREATE TRIGGER archivo_de_presupuesto_solo_insercion BEFORE UPDATE ON archivo_de_presupuesto FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER archivo_de_presupuesto_sin_borrado BEFORE DELETE ON archivo_de_presupuesto FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER archivo_de_presupuesto_sin_truncate BEFORE TRUNCATE ON archivo_de_presupuesto FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER plantilla_de_presupuesto_alta BEFORE INSERT ON plantilla_de_presupuesto FOR EACH ROW EXECUTE FUNCTION presupuesto_plantilla_validar_alta();
CREATE TRIGGER plantilla_de_presupuesto_solo_insercion BEFORE UPDATE ON plantilla_de_presupuesto FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER plantilla_de_presupuesto_sin_borrado BEFORE DELETE ON plantilla_de_presupuesto FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER plantilla_de_presupuesto_sin_truncate BEFORE TRUNCATE ON plantilla_de_presupuesto FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

REVOKE ALL ON archivo_de_presupuesto, plantilla_de_presupuesto FROM PUBLIC;
GRANT SELECT ON archivo_de_presupuesto, plantilla_de_presupuesto TO pedernal_app;
GRANT INSERT (id, empresa_id, clase, tipo_de_contenido, tamano_en_bytes, huella_sha256, clave_del_objeto, cargado_por) ON archivo_de_presupuesto TO pedernal_app;
GRANT INSERT (id, empresa_id, version, razon_social, cuit, banco, tipo_de_cuenta, cbu, alias, telefono, correo, web, direccion, firmante, cargo, cabecera_id, firma_id, huella, creada_por) ON plantilla_de_presupuesto TO pedernal_app;

ALTER TABLE archivo_de_presupuesto ENABLE ROW LEVEL SECURITY;
ALTER TABLE archivo_de_presupuesto FORCE ROW LEVEL SECURITY;
ALTER TABLE plantilla_de_presupuesto ENABLE ROW LEVEL SECURITY;
ALTER TABLE plantilla_de_presupuesto FORCE ROW LEVEL SECURITY;
CREATE POLICY archivo_de_presupuesto_app_leer ON archivo_de_presupuesto FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY archivo_de_presupuesto_app_alta ON archivo_de_presupuesto FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY plantilla_de_presupuesto_app_leer ON plantilla_de_presupuesto FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY plantilla_de_presupuesto_app_alta ON plantilla_de_presupuesto FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));

-- Hasta que la plataforma decida otra cosa, ni las plantillas de rol ni un rol propio llevan `presupuestos.configurar_documento` (la base lo rechaza): solo la tiene el gerente. Idempotente.
INSERT INTO piso_de_plataforma (accion, tipo, autor) VALUES
  ('presupuestos.configurar_documento', 'SOLO_GERENTE', 'migracion:0223')
ON CONFLICT (accion) DO NOTHING;
