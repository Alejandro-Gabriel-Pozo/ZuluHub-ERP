-- 0196_pedidos_de_pago: el PEDIDO DE PAGO a Administración Central por correo (Compras; tramo 2 del circuito de pagos a proveedores). Decisiones del dueño del 12 al 16/12/2026: Administración Central paga
-- TODO lo que va por transferencia; ENVIAR el pedido es aprobarlo (no hay paso de aprobación); el correo con los archivos de las facturas se mantiene.
-- Un pedido es de UN proveedor (la maqueta: «un correo por proveedor»; Padre, 17/12/2026, SUPUESTO (DEC-COM-196) reversible mientras esta migración no esté aplicada): si se piden facturas de varios, el caso de uso crea un pedido por proveedor.
-- ADITIVA: cinco tablas nuevas, ninguna columna ni función existente se toca. Reversión aparte (`migraciones/reversiones/0196_revertir_pedidos_de_pago.sql`; FRENA con filas).
--  * Solo inserción en las cinco; anular un pedido es una fila ESPEJO (no «des-envía» el mail). INSERT por columna, RLS activa y forzada, nadie recibe UPDATE, DELETE ni TRUNCATE.
--  * El importe de cada línea es lo PEDIDO (una foto), no el saldo: el saldo vive en el libro (0092) y lo lee el caso de uso bajo el bloqueo por factura. La base garantiza que el total del pedido es la suma
--    de sus líneas y que un original tiene al menos una (disparador diferido).
--  * Un solo envío exitoso por pedido (único parcial) y los archivos que viajan no pasan de 28 MB (el límite de Resend es 40 MB del mail DESPUÉS de Base64: 28 × 1,34 ≈ 37,5).
--  * La dirección del destinatario repite la regla de la primitiva de correo de contacto (`emailDeContactoDesdeTexto`, como `sucursal_correo_ck` de 0019); una prueba compara la base con la primitiva.
--  * SUPUESTO (DEC-COM-196): moneda ARS (como 0133). `token_de_respuesta` es un secreto portador (la dirección de respuesta del pedido): único en TODA la base porque la recepción lo busca sin contexto de empresa.
--  * UUID v7 en las tablas con `id` (regla desde 0180). Persona = la del contexto firmado. La auditoría la escribe el caso de uso en la misma transacción.
-- DEPENDE de 0001, 0007, 0025, 0037 (`comprobante_de_proveedor`), 0129, 0133 y 0195; se comprueba al empezar.
DO $$
BEGIN
  IF to_regclass('public.archivo_adjunto') IS NULL OR to_regclass('public.pago_a_proveedor') IS NULL OR to_regclass('public.comprobante_de_proveedor') IS NULL
     OR to_regprocedure('public.app_persona_id()') IS NULL OR to_regprocedure('public.app_empresa_id()') IS NULL
     OR to_regprocedure('public.solo_insercion()') IS NULL OR to_regprocedure('public.empresa_operable(uuid)') IS NULL
     OR to_regprocedure('public.texto_de_catalogo_valido(text, integer)') IS NULL THEN
    RAISE EXCEPTION 'los pedidos de pago requieren 0001, 0007, 0025, 0037, 0129, 0133 y 0195 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.pedido_de_pago') IS NOT NULL OR to_regclass('public.destinatario_de_pedidos') IS NOT NULL
     OR to_regclass('public.pedido_de_pago_factura') IS NOT NULL OR to_regclass('public.pedido_de_pago_archivo') IS NOT NULL OR to_regclass('public.envio_de_pedido') IS NOT NULL THEN
    RAISE EXCEPTION 'los pedidos de pago nacen en 0196: alguna de sus tablas ya existe' USING ERRCODE = '55000';
  END IF;
END
$$;

-- 1. A quién se manda (Administración Central): versiones de solo inserción; rige la de mayor número.
CREATE TABLE destinatario_de_pedidos (
  empresa_id  uuid NOT NULL REFERENCES empresa (id),
  version     integer NOT NULL CONSTRAINT destinatario_version_ck CHECK (version >= 1),
  direccion   text NOT NULL CONSTRAINT destinatario_direccion_ck CHECK (direccion = lower(btrim(direccion)) AND char_length(direccion) <= 254 AND direccion ~ '^\S+@\S+$' AND direccion !~ '[\x01-\x1F\x7F-\x9F]'),
  cargado_en  timestamptz NOT NULL DEFAULT now(),
  cargado_por uuid NOT NULL REFERENCES persona (id),
  CONSTRAINT destinatario_de_pedidos_pkey PRIMARY KEY (empresa_id, version)
);

-- 2. El pedido (enviar = crear). El espejo lo anula.
CREATE TABLE pedido_de_pago (
  id                  uuid NOT NULL DEFAULT uuidv7(),
  empresa_id          uuid NOT NULL REFERENCES empresa (id),
  proveedor_id        uuid NOT NULL,
  -- El número que ve la gente («PP-000123»): lo asigna la base al insertar el original (bloqueo por empresa: dos pedidos a la vez no repiten ni saltean; si la transacción cae, no se consume). El espejo no lleva.
  numero              integer CONSTRAINT pedido_numero_ck CHECK (numero IS NULL OR numero BETWEEN 1 AND 999999),
  nota                text CONSTRAINT pedido_nota_ck CHECK (nota IS NULL OR texto_de_catalogo_valido(nota, 500)),
  destinatario        text NOT NULL CONSTRAINT pedido_destinatario_ck CHECK (destinatario = lower(btrim(destinatario)) AND char_length(destinatario) <= 254 AND destinatario ~ '^\S+@\S+$' AND destinatario !~ '[\x01-\x1F\x7F-\x9F]'),
  token_de_respuesta  text CONSTRAINT pedido_token_ck CHECK (token_de_respuesta IS NULL OR token_de_respuesta ~ '^[0-9a-f]{32}$'),
  total               numeric(18,2) NOT NULL CONSTRAINT pedido_total_ck CHECK (total > 0 AND total <= 999999999.99),
  moneda              char(3) NOT NULL DEFAULT 'ARS' CONSTRAINT pedido_moneda_ck CHECK (moneda = 'ARS'),
  clave_idempotencia  text NOT NULL CONSTRAINT pedido_clave_ck CHECK (clave_idempotencia ~ '^[A-Za-z0-9_-]{16,128}$'),
  huella              text NOT NULL CONSTRAINT pedido_huella_ck CHECK (huella ~ '^[0-9a-f]{64}$'),
  anula_a             uuid,
  motivo_de_anulacion text CONSTRAINT pedido_motivo_ck CHECK (motivo_de_anulacion IS NULL OR texto_de_catalogo_valido(motivo_de_anulacion, 500)),
  registrado_en       timestamptz NOT NULL DEFAULT now(),
  registrado_por      uuid NOT NULL REFERENCES persona (id),
  CONSTRAINT pedido_de_pago_pkey PRIMARY KEY (id),
  CONSTRAINT pedido_de_pago_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT pedido_de_pago_clave_uk UNIQUE (empresa_id, clave_idempotencia),
  CONSTRAINT pedido_de_pago_token_uk UNIQUE (token_de_respuesta),
  CONSTRAINT pedido_de_pago_anula_uk UNIQUE (empresa_id, anula_a),
  CONSTRAINT pedido_de_pago_numero_uk UNIQUE (empresa_id, numero),
  CONSTRAINT pedido_de_pago_proveedor_fkey FOREIGN KEY (proveedor_id, empresa_id) REFERENCES parte (id, empresa_id),
  CONSTRAINT pedido_de_pago_anula_fkey FOREIGN KEY (anula_a, empresa_id) REFERENCES pedido_de_pago (id, empresa_id),
  -- El original lleva token y el espejo, su motivo. Un pedido no se anula a sí mismo.
  CONSTRAINT pedido_espejo_ck CHECK ((anula_a IS NULL) = (motivo_de_anulacion IS NULL) AND (anula_a IS NULL) = (token_de_respuesta IS NOT NULL) AND (anula_a IS NULL) = (numero IS NOT NULL) AND anula_a IS DISTINCT FROM id)
);

-- 3. Qué facturas pide y cuánto de cada una (importe pedido = foto, no saldo).
CREATE TABLE pedido_de_pago_factura (
  empresa_id     uuid NOT NULL REFERENCES empresa (id),
  pedido_id      uuid NOT NULL,
  numero         integer NOT NULL CONSTRAINT pedido_factura_numero_ck CHECK (numero BETWEEN 1 AND 200),
  comprobante_id uuid NOT NULL,
  importe_pedido numeric(18,2) NOT NULL CONSTRAINT pedido_factura_importe_ck CHECK (importe_pedido > 0 AND importe_pedido <= 999999999.99),
  CONSTRAINT pedido_de_pago_factura_pkey PRIMARY KEY (empresa_id, pedido_id, numero),
  CONSTRAINT pedido_de_pago_factura_uno_uk UNIQUE (empresa_id, pedido_id, comprobante_id),
  CONSTRAINT pedido_factura_pedido_fkey FOREIGN KEY (pedido_id, empresa_id) REFERENCES pedido_de_pago (id, empresa_id),
  CONSTRAINT pedido_factura_comprobante_fkey FOREIGN KEY (comprobante_id, empresa_id) REFERENCES comprobante_de_proveedor (id, empresa_id)
);
CREATE INDEX pedido_factura_comprobante_ix ON pedido_de_pago_factura (empresa_id, comprobante_id);

-- 4. Los archivos que viajan en el mail (adjuntos vigentes de las facturas del pedido; el tamaño es el del adjunto). Los de un PAGO no viajan.
CREATE TABLE pedido_de_pago_archivo (
  empresa_id      uuid NOT NULL REFERENCES empresa (id),
  pedido_id       uuid NOT NULL,
  adjunto_id      uuid NOT NULL,
  tamano_en_bytes bigint NOT NULL CONSTRAINT pedido_archivo_tamano_ck CHECK (tamano_en_bytes BETWEEN 1 AND 10485760),
  CONSTRAINT pedido_de_pago_archivo_pkey PRIMARY KEY (empresa_id, pedido_id, adjunto_id),
  CONSTRAINT pedido_archivo_pedido_fkey FOREIGN KEY (pedido_id, empresa_id) REFERENCES pedido_de_pago (id, empresa_id),
  CONSTRAINT pedido_archivo_adjunto_fkey FOREIGN KEY (adjunto_id, empresa_id) REFERENCES archivo_adjunto (id, empresa_id)
);

-- 5. Qué pasó con el mail (solo inserción: cada intento y su resultado son filas nuevas). UN solo envío exitoso por pedido.
CREATE TABLE envio_de_pedido (
  id               uuid NOT NULL DEFAULT uuidv7(),
  empresa_id       uuid NOT NULL REFERENCES empresa (id),
  pedido_id        uuid NOT NULL,
  intento          integer NOT NULL CONSTRAINT envio_intento_ck CHECK (intento >= 1),
  resultado        text NOT NULL CONSTRAINT envio_resultado_ck CHECK (resultado IN ('ENVIADO', 'FALLO_DEFINITIVO', 'FALLO_REINTENTABLE')),
  id_del_proveedor text CONSTRAINT envio_proveedor_ck CHECK (id_del_proveedor IS NULL OR id_del_proveedor ~ '^[A-Za-z0-9_-]{1,100}$'),
  message_id       text CONSTRAINT envio_message_id_ck CHECK (message_id IS NULL OR (char_length(message_id) <= 300 AND message_id ~ '^<[!-~]+>$')),
  motivo           text CONSTRAINT envio_motivo_ck CHECK (motivo IS NULL OR texto_de_catalogo_valido(motivo, 300)),
  registrado_en    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT envio_de_pedido_pkey PRIMARY KEY (id),
  CONSTRAINT envio_de_pedido_intento_uk UNIQUE (empresa_id, pedido_id, intento),
  CONSTRAINT envio_pedido_fkey FOREIGN KEY (pedido_id, empresa_id) REFERENCES pedido_de_pago (id, empresa_id),
  CONSTRAINT envio_enviado_ck CHECK ((resultado = 'ENVIADO') = (message_id IS NOT NULL))
);
-- Un reintento del trabajo no registra un segundo ENVIADO (ni manda un segundo mail: además lleva la misma clave de idempotencia ante el proveedor).
CREATE UNIQUE INDEX envio_de_pedido_enviado_uk ON envio_de_pedido (empresa_id, pedido_id) WHERE resultado = 'ENVIADO';

-- ---------------------------------------------------------------------------------------------
-- Invariantes por disparador
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION pedido_de_pago_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_o public.pedido_de_pago%ROWTYPE;
BEGIN
  IF NEW.registrado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el pedido lo registra la persona del contexto' USING ERRCODE = '42501';
  END IF;
  IF NEW.anula_a IS NOT NULL THEN
    -- Mismo bloqueo por pedido que toma el registro de un envío: anular y enviar a la vez se serializan y el que llega segundo ve el estado del primero.
    PERFORM pg_advisory_xact_lock(hashtextextended('pedido-envio:' || NEW.empresa_id::text || ':' || NEW.anula_a::text, 0));
    SELECT * INTO v_o FROM public.pedido_de_pago WHERE id = NEW.anula_a AND empresa_id = NEW.empresa_id;
    IF NOT FOUND OR v_o.anula_a IS NOT NULL OR v_o.destinatario IS DISTINCT FROM NEW.destinatario OR v_o.total IS DISTINCT FROM NEW.total
       OR v_o.proveedor_id IS DISTINCT FROM NEW.proveedor_id THEN
      RAISE EXCEPTION 'el espejo anula un pedido original del mismo proveedor, destinatario e importe' USING ERRCODE = '23514';
    END IF;
  ELSE
    -- El número visible: el siguiente de la empresa, bajo un bloqueo por empresa que dura hasta el commit (sin huecos por reintento).
    PERFORM pg_advisory_xact_lock(hashtextextended('pedido-numero:' || NEW.empresa_id::text, 0));
    SELECT COALESCE(max(numero), 0) + 1 INTO NEW.numero FROM public.pedido_de_pago WHERE empresa_id = NEW.empresa_id;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER pedido_alta BEFORE INSERT ON pedido_de_pago FOR EACH ROW EXECUTE FUNCTION pedido_de_pago_validar_alta();

-- Línea: bajo el MISMO bloqueo por factura que usa el caso de uso al leer el saldo (que las toma siempre ordenadas por id de comprobante: dos pedidos con las mismas facturas no se traban).
-- No se pide una factura anulada ni una nota de crédito; el resto (saldo pendiente, clase) lo decide el caso de uso con el libro, que es quien lo sabe.
CREATE FUNCTION pedido_factura_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_c public.comprobante_de_proveedor%ROWTYPE;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('pedido-de-factura:' || NEW.empresa_id::text || ':' || NEW.comprobante_id::text, 0));
  IF EXISTS (SELECT 1 FROM public.pedido_de_pago p WHERE p.id = NEW.pedido_id AND p.empresa_id = NEW.empresa_id AND p.anula_a IS NOT NULL) THEN
    RAISE EXCEPTION 'un pedido espejo no lleva facturas' USING ERRCODE = '23514';
  END IF;
  SELECT * INTO v_c FROM public.comprobante_de_proveedor WHERE id = NEW.comprobante_id AND empresa_id = NEW.empresa_id;
  IF NOT FOUND OR v_c.estado = 'ANULADO' OR v_c.clase = 'NOTA_DE_CREDITO' THEN
    RAISE EXCEPTION 'no se pide el pago de un comprobante anulado ni de una nota de crédito' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.pedido_de_pago p WHERE p.id = NEW.pedido_id AND p.empresa_id = NEW.empresa_id AND p.proveedor_id = v_c.proveedor_id) THEN
    RAISE EXCEPTION 'todas las facturas de un pedido son del proveedor del pedido' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER pedido_factura_alta BEFORE INSERT ON pedido_de_pago_factura FOR EACH ROW EXECUTE FUNCTION pedido_factura_validar_alta();

-- Total y líneas, al confirmar: un original tiene al menos una línea y su total es la suma de los importes pedidos; el espejo no lleva líneas. Se dispara al insertar el pedido y al insertar cada línea
-- (una línea agregada después a un pedido ya confirmado rompe la suma y la confirmación falla).
CREATE FUNCTION pedido_de_pago_comprobar_total() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_pedido uuid;
  v_p public.pedido_de_pago%ROWTYPE;
  v_lineas integer;
  v_suma numeric;
BEGIN
  IF TG_TABLE_NAME = 'pedido_de_pago' THEN
    v_pedido := NEW.id;
  ELSE
    v_pedido := NEW.pedido_id;
  END IF;
  SELECT * INTO v_p FROM public.pedido_de_pago WHERE id = v_pedido AND empresa_id = NEW.empresa_id;
  SELECT count(*), COALESCE(sum(importe_pedido), 0) INTO v_lineas, v_suma
    FROM public.pedido_de_pago_factura WHERE empresa_id = NEW.empresa_id AND pedido_id = v_pedido;
  IF v_p.anula_a IS NULL THEN
    IF v_lineas = 0 OR v_suma IS DISTINCT FROM v_p.total THEN
      RAISE EXCEPTION 'el pedido lleva al menos una factura y su total es la suma de lo pedido de cada una' USING ERRCODE = '23514';
    END IF;
  ELSIF v_lineas > 0 THEN
    RAISE EXCEPTION 'un pedido espejo no lleva facturas' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER pedido_total_pedido AFTER INSERT ON pedido_de_pago DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION pedido_de_pago_comprobar_total();
CREATE CONSTRAINT TRIGGER pedido_total_linea AFTER INSERT ON pedido_de_pago_factura DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION pedido_de_pago_comprobar_total();

-- Archivo: adjunto ORIGINAL VIGENTE de una factura del pedido (no espejo ni anulado, no de un pago), con el tamaño del adjunto, y el total del pedido no pasa de 28 MB.
CREATE FUNCTION pedido_archivo_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_a public.archivo_adjunto%ROWTYPE;
  v_suma bigint;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('pedido-archivos:' || NEW.empresa_id::text || ':' || NEW.pedido_id::text, 0));
  SELECT * INTO v_a FROM public.archivo_adjunto WHERE id = NEW.adjunto_id AND empresa_id = NEW.empresa_id;
  IF NOT FOUND OR v_a.anula_a IS NOT NULL OR v_a.comprobante_id IS NULL
     OR EXISTS (SELECT 1 FROM public.archivo_adjunto e WHERE e.empresa_id = NEW.empresa_id AND e.anula_a = NEW.adjunto_id)
     OR NOT EXISTS (SELECT 1 FROM public.pedido_de_pago_factura l WHERE l.empresa_id = NEW.empresa_id AND l.pedido_id = NEW.pedido_id AND l.comprobante_id = v_a.comprobante_id) THEN
    RAISE EXCEPTION 'solo viaja un adjunto vigente de una factura del pedido' USING ERRCODE = '23514';
  END IF;
  IF NEW.tamano_en_bytes IS DISTINCT FROM v_a.tamano_en_bytes THEN
    RAISE EXCEPTION 'el tamaño es el del adjunto' USING ERRCODE = '23514';
  END IF;
  SELECT COALESCE(sum(tamano_en_bytes), 0) INTO v_suma FROM public.pedido_de_pago_archivo WHERE empresa_id = NEW.empresa_id AND pedido_id = NEW.pedido_id;
  IF v_suma + NEW.tamano_en_bytes > 29360128 THEN
    RAISE EXCEPTION 'los archivos del pedido superan 28 MB' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER pedido_archivo_alta BEFORE INSERT ON pedido_de_pago_archivo FOR EACH ROW EXECUTE FUNCTION pedido_archivo_validar_alta();

CREATE FUNCTION destinatario_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.cargado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el destinatario lo carga la persona del contexto' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('destinatario:' || NEW.empresa_id::text, 0));
  IF NEW.version IS DISTINCT FROM (SELECT COALESCE(max(version), 0) + 1 FROM public.destinatario_de_pedidos WHERE empresa_id = NEW.empresa_id) THEN
    RAISE EXCEPTION 'las versiones del destinatario van 1, 2, 3 sin saltos' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER destinatario_alta BEFORE INSERT ON destinatario_de_pedidos FOR EACH ROW EXECUTE FUNCTION destinatario_validar_alta();

-- Envío: solo de un pedido ORIGINAL (un espejo es una anulación, no se envía) y bajo el bloqueo por pedido que también toma la anulación. Que un pedido ya anulado no se envíe lo decide el caso de uso bajo ese bloqueo.
CREATE FUNCTION envio_de_pedido_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('pedido-envio:' || NEW.empresa_id::text || ':' || NEW.pedido_id::text, 0));
  IF NOT EXISTS (SELECT 1 FROM public.pedido_de_pago p WHERE p.id = NEW.pedido_id AND p.empresa_id = NEW.empresa_id AND p.anula_a IS NULL) THEN
    RAISE EXCEPTION 'un envío es de un pedido original, no de una anulación' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER envio_alta BEFORE INSERT ON envio_de_pedido FOR EACH ROW EXECUTE FUNCTION envio_de_pedido_validar_alta();

CREATE TRIGGER pedido_solo_insercion BEFORE UPDATE OR DELETE ON pedido_de_pago FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER pedido_sin_truncate BEFORE TRUNCATE ON pedido_de_pago FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER pedido_factura_solo_insercion BEFORE UPDATE OR DELETE ON pedido_de_pago_factura FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER pedido_factura_sin_truncate BEFORE TRUNCATE ON pedido_de_pago_factura FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER pedido_archivo_solo_insercion BEFORE UPDATE OR DELETE ON pedido_de_pago_archivo FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER pedido_archivo_sin_truncate BEFORE TRUNCATE ON pedido_de_pago_archivo FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER envio_solo_insercion BEFORE UPDATE OR DELETE ON envio_de_pedido FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER envio_sin_truncate BEFORE TRUNCATE ON envio_de_pedido FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER destinatario_solo_insercion BEFORE UPDATE OR DELETE ON destinatario_de_pedidos FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER destinatario_sin_truncate BEFORE TRUNCATE ON destinatario_de_pedidos FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

-- ---------------------------------------------------------------------------------------------
-- Privilegios por columna (sin UPDATE ni DELETE) y RLS activa y forzada
-- ---------------------------------------------------------------------------------------------
REVOKE ALL ON destinatario_de_pedidos, pedido_de_pago, pedido_de_pago_factura, pedido_de_pago_archivo, envio_de_pedido FROM PUBLIC;
GRANT SELECT ON destinatario_de_pedidos, pedido_de_pago, pedido_de_pago_factura, pedido_de_pago_archivo, envio_de_pedido TO pedernal_app;
GRANT INSERT (empresa_id, version, direccion, cargado_por) ON destinatario_de_pedidos TO pedernal_app;
GRANT INSERT (id, empresa_id, proveedor_id, nota, destinatario, token_de_respuesta, total, moneda, clave_idempotencia, huella, anula_a, motivo_de_anulacion, registrado_por) ON pedido_de_pago TO pedernal_app;
GRANT INSERT (empresa_id, pedido_id, numero, comprobante_id, importe_pedido) ON pedido_de_pago_factura TO pedernal_app;
GRANT INSERT (empresa_id, pedido_id, adjunto_id, tamano_en_bytes) ON pedido_de_pago_archivo TO pedernal_app;
GRANT INSERT (id, empresa_id, pedido_id, intento, resultado, id_del_proveedor, message_id, motivo) ON envio_de_pedido TO pedernal_app;

ALTER TABLE destinatario_de_pedidos ENABLE ROW LEVEL SECURITY;
ALTER TABLE destinatario_de_pedidos FORCE ROW LEVEL SECURITY;
ALTER TABLE pedido_de_pago ENABLE ROW LEVEL SECURITY;
ALTER TABLE pedido_de_pago FORCE ROW LEVEL SECURITY;
ALTER TABLE pedido_de_pago_factura ENABLE ROW LEVEL SECURITY;
ALTER TABLE pedido_de_pago_factura FORCE ROW LEVEL SECURITY;
ALTER TABLE pedido_de_pago_archivo ENABLE ROW LEVEL SECURITY;
ALTER TABLE pedido_de_pago_archivo FORCE ROW LEVEL SECURITY;
ALTER TABLE envio_de_pedido ENABLE ROW LEVEL SECURITY;
ALTER TABLE envio_de_pedido FORCE ROW LEVEL SECURITY;
CREATE POLICY destinatario_leer ON destinatario_de_pedidos FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY destinatario_alta ON destinatario_de_pedidos FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND cargado_por IS NOT DISTINCT FROM (SELECT app_persona_id()));
CREATE POLICY pedido_leer ON pedido_de_pago FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY pedido_alta ON pedido_de_pago FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND registrado_por IS NOT DISTINCT FROM (SELECT app_persona_id()));
CREATE POLICY pedido_factura_leer ON pedido_de_pago_factura FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY pedido_factura_alta ON pedido_de_pago_factura FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY pedido_archivo_leer ON pedido_de_pago_archivo FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY pedido_archivo_alta ON pedido_de_pago_archivo FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY envio_leer ON envio_de_pedido FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY envio_alta ON envio_de_pedido FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
