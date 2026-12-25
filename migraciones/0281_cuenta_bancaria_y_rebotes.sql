-- 0281_cuenta_bancaria_y_rebotes: etapa 1 del plan de pagos (dueño, 25/12/2026). La CUENTA BANCARIA del proveedor con historial (1a), que una factura no esté en dos pedidos vigentes (1b) y el
-- REBOTE del mail con su reenvío (1c).
--  * La cuenta es por proveedor y moneda (hoy solo ARS) y se versiona: cargar otro CBU agrega una fila, no pisa la anterior. Se paga por CBU; el alias es una referencia opcional.
--    Confirmación (con qué contacto, quién, cuándo) y «Con problema» (quién avisó, qué dijo, quién registró) son filas aparte: el estado se calcula.
--  * `pedido_cuenta` y `pago_cuenta` dicen qué versión salió en cada mail y con cuál se pagó.
--  * `pedido_de_pago_factura`: un disparador NUEVO rechaza una factura que ya está en otro pedido sin anular. No revisa filas viejas (no puede fallar la migración por datos existentes) y anular
--    un pedido libera sus facturas.
--  * Rebote: el mail no llegó. Solo entonces se puede reenviar el MISMO pedido (mismo contenido), con número de envío 2, 3… `envio_de_pedido` suma la columna `numero_de_envio` (por omisión 1,
--    compatible con el código anterior) y el único «un solo ENVIADO por pedido» pasa a ser «un solo ENVIADO por pedido y número de envío».
-- ADITIVA salvo ese índice, que se reemplaza en la misma transacción. Reversión: `migraciones/reversiones/0281_revertir_cuenta_bancaria_y_rebotes.sql` (FRENA con filas).
--  * Solo inserción, INSERT por columna, RLS activa y forzada; nadie recibe UPDATE, DELETE ni TRUNCATE. UUID v7. La persona es la del contexto firmado. La auditoría la escribe el caso de uso.
--  * El rebote llega sin contexto de empresa: misma puerta pública que las respuestas (0206), por el identificador que dio el proveedor de correo. Ninguna función SECURITY DEFINER.
-- DEPENDE de 0001, 0007, 0025, 0034, 0037, 0196 y 0206. Solo corre contra el Postgres local de las pruebas; nunca contra Neon (la aplica `migrar.yml`).
DO $$
BEGIN
  IF to_regclass('public.parte') IS NULL OR to_regclass('public.pedido_de_pago') IS NULL OR to_regclass('public.envio_de_pedido') IS NULL OR to_regclass('public.pago_de_comprobante') IS NULL
     OR to_regclass('public.respuesta_de_pedido') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pedernal_publico') OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pedernal_app')
     OR to_regprocedure('public.app_persona_id()') IS NULL OR to_regprocedure('public.app_empresa_id()') IS NULL OR to_regprocedure('public.solo_insercion()') IS NULL
     OR to_regprocedure('public.empresa_operable(uuid)') IS NULL OR to_regprocedure('public.texto_de_catalogo_valido(text, integer)') IS NULL OR to_regprocedure('pg_catalog.uuidv7()') IS NULL THEN
    RAISE EXCEPTION 'la cuenta del proveedor requiere 0001, 0007, 0025, 0034, 0037, 0196 y 0206 aplicadas antes y Postgres 18 (uuidv7)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.cuenta_bancaria_del_proveedor') IS NOT NULL OR to_regclass('public.confirmacion_de_cuenta') IS NOT NULL OR to_regclass('public.problema_de_cuenta') IS NOT NULL
     OR to_regclass('public.pedido_cuenta') IS NOT NULL OR to_regclass('public.pago_cuenta') IS NOT NULL OR to_regclass('public.rebote_de_pedido') IS NOT NULL
     OR to_regclass('public.reenvio_de_pedido') IS NOT NULL THEN
    RAISE EXCEPTION 'las tablas de 0281 ya existen (alguien las creó a mano); hay que revisarlas antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

-- 1. La cuenta del proveedor, versionada.
CREATE TABLE cuenta_bancaria_del_proveedor (
  id           uuid NOT NULL DEFAULT uuidv7(),
  empresa_id   uuid NOT NULL REFERENCES empresa (id),
  proveedor_id uuid NOT NULL,
  moneda       char(3) NOT NULL DEFAULT 'ARS' CONSTRAINT cuenta_moneda_ck CHECK (moneda = 'ARS'),
  version      integer NOT NULL CONSTRAINT cuenta_version_ck CHECK (version >= 1),
  titular      text NOT NULL CONSTRAINT cuenta_titular_ck CHECK (texto_de_catalogo_valido(titular, 140)),
  cuit_titular text NOT NULL CONSTRAINT cuenta_cuit_ck CHECK (cuit_titular ~ '^[0-9]{11}$'),
  banco        text NOT NULL CONSTRAINT cuenta_banco_ck CHECK (texto_de_catalogo_valido(banco, 80)),
  cbu          text NOT NULL CONSTRAINT cuenta_cbu_ck CHECK (cbu ~ '^[0-9]{22}$'),
  alias        text CONSTRAINT cuenta_alias_ck CHECK (alias IS NULL OR alias ~ '^[A-Za-z0-9.-]{6,20}$'),
  cargado_en   timestamptz NOT NULL DEFAULT now(),
  cargado_por  uuid NOT NULL REFERENCES persona (id),
  CONSTRAINT cuenta_bancaria_del_proveedor_pkey PRIMARY KEY (id),
  CONSTRAINT cuenta_bancaria_del_proveedor_id_empresa_uk UNIQUE (id, empresa_id),
  -- Dos cargas a la vez sobre la misma versión vista: entra una sola.
  CONSTRAINT cuenta_bancaria_del_proveedor_version_uk UNIQUE (empresa_id, proveedor_id, moneda, version),
  CONSTRAINT cuenta_bancaria_del_proveedor_parte_fkey FOREIGN KEY (proveedor_id, empresa_id) REFERENCES parte (id, empresa_id)
);

CREATE TABLE confirmacion_de_cuenta (
  empresa_id     uuid NOT NULL REFERENCES empresa (id),
  cuenta_id      uuid NOT NULL,
  medio          text NOT NULL CONSTRAINT confirmacion_medio_ck CHECK (medio IN ('TELEFONO', 'EMAIL')),
  contacto       text NOT NULL CONSTRAINT confirmacion_contacto_ck CHECK (char_length(contacto) BETWEEN 1 AND 254 AND contacto ~ '^[ -~]+$'),
  -- La charla (dueño, 25/12/2026): cómo se habló, con quién y qué día. `medio` y `contacto` son el dato de la ficha por el que se hizo.
  como           text NOT NULL CONSTRAINT confirmacion_como_ck CHECK (como IN ('TELEFONO', 'WHATSAPP', 'EN_PERSONA', 'OTRO')),
  atendio        text NOT NULL CONSTRAINT confirmacion_atendio_ck CHECK (texto_de_catalogo_valido(atendio, 80)),
  hablado_el     date NOT NULL,
  -- De dónde salió el contacto, en la primera confirmación de un proveedor.
  origen_del_contacto text CONSTRAINT confirmacion_origen_ck CHECK (origen_del_contacto IS NULL OR origen_del_contacto IN ('FACTURA', 'WEB', 'EN_PERSONA', 'OTRO')),
  detalle_del_origen text CONSTRAINT confirmacion_detalle_ck CHECK (detalle_del_origen IS NULL OR texto_de_catalogo_valido(detalle_del_origen, 120)),
  CONSTRAINT confirmacion_otro_ck CHECK ((origen_del_contacto IS NOT DISTINCT FROM 'OTRO') = (detalle_del_origen IS NOT NULL)),
  -- Se habló al dato ANTERIOR de la ficha porque el actual se cambió hace poco.
  contacto_anterior boolean NOT NULL DEFAULT false,
  confirmado_en  timestamptz NOT NULL DEFAULT now(),
  confirmado_por uuid NOT NULL REFERENCES persona (id),
  CONSTRAINT confirmacion_de_cuenta_pkey PRIMARY KEY (empresa_id, cuenta_id),
  CONSTRAINT confirmacion_cuenta_fkey FOREIGN KEY (cuenta_id, empresa_id) REFERENCES cuenta_bancaria_del_proveedor (id, empresa_id)
);

CREATE TABLE problema_de_cuenta (
  empresa_id     uuid NOT NULL REFERENCES empresa (id),
  cuenta_id      uuid NOT NULL,
  avisado_por    text NOT NULL CONSTRAINT problema_avisado_ck CHECK (texto_de_catalogo_valido(avisado_por, 80)),
  detalle        text NOT NULL CONSTRAINT problema_detalle_ck CHECK (texto_de_catalogo_valido(detalle, 500)),
  registrado_en  timestamptz NOT NULL DEFAULT now(),
  registrado_por uuid NOT NULL REFERENCES persona (id),
  CONSTRAINT problema_de_cuenta_pkey PRIMARY KEY (empresa_id, cuenta_id),
  CONSTRAINT problema_cuenta_fkey FOREIGN KEY (cuenta_id, empresa_id) REFERENCES cuenta_bancaria_del_proveedor (id, empresa_id)
);

-- El teléfono o el correo que la ficha tenía ANTES de cada cambio (dueño, 25/12/2026: un contacto recién cambiado no sirve para confirmar; el anterior sí). Es dato personal: anonimizar la parte lo vacía
-- (por eso tiene UPDATE solo sobre el valor y no es de solo inserción).
CREATE TABLE contacto_anterior_de_parte (
  id             uuid NOT NULL DEFAULT uuidv7(),
  empresa_id     uuid NOT NULL REFERENCES empresa (id),
  parte_id       uuid NOT NULL,
  medio          text NOT NULL CONSTRAINT contacto_anterior_medio_ck CHECK (medio IN ('TELEFONO', 'EMAIL')),
  valor_anterior text CONSTRAINT contacto_anterior_valor_ck CHECK (valor_anterior IS NULL OR char_length(valor_anterior) <= 254),
  cambiado_en    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT contacto_anterior_de_parte_pkey PRIMARY KEY (id),
  CONSTRAINT contacto_anterior_parte_fkey FOREIGN KEY (parte_id, empresa_id) REFERENCES parte (id, empresa_id)
);
CREATE INDEX contacto_anterior_de_parte_ix ON contacto_anterior_de_parte (empresa_id, parte_id, cambiado_en);
REVOKE ALL ON contacto_anterior_de_parte FROM PUBLIC;
GRANT SELECT ON contacto_anterior_de_parte TO pedernal_app;
GRANT INSERT (id, empresa_id, parte_id, medio, valor_anterior) ON contacto_anterior_de_parte TO pedernal_app;
GRANT UPDATE (valor_anterior) ON contacto_anterior_de_parte TO pedernal_app;
ALTER TABLE contacto_anterior_de_parte ENABLE ROW LEVEL SECURITY;
ALTER TABLE contacto_anterior_de_parte FORCE ROW LEVEL SECURITY;
CREATE POLICY contacto_anterior_leer ON contacto_anterior_de_parte FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY contacto_anterior_alta ON contacto_anterior_de_parte FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY contacto_anterior_vaciar ON contacto_anterior_de_parte FOR UPDATE TO pedernal_app USING (empresa_id = (SELECT app_empresa_id())) WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND valor_anterior IS NULL);

-- 2. Qué cuenta salió en cada envío y con cuál se pagó.
CREATE TABLE pedido_cuenta (
  empresa_id      uuid NOT NULL REFERENCES empresa (id),
  pedido_id       uuid NOT NULL,
  numero_de_envio integer NOT NULL CONSTRAINT pedido_cuenta_envio_ck CHECK (numero_de_envio >= 1),
  cuenta_id       uuid NOT NULL,
  CONSTRAINT pedido_cuenta_pkey PRIMARY KEY (empresa_id, pedido_id, numero_de_envio),
  CONSTRAINT pedido_cuenta_pedido_fkey FOREIGN KEY (pedido_id, empresa_id) REFERENCES pedido_de_pago (id, empresa_id),
  CONSTRAINT pedido_cuenta_cuenta_fkey FOREIGN KEY (cuenta_id, empresa_id) REFERENCES cuenta_bancaria_del_proveedor (id, empresa_id)
);

CREATE TABLE pago_cuenta (
  empresa_id uuid NOT NULL REFERENCES empresa (id),
  pago_id    uuid NOT NULL,
  cuenta_id  uuid NOT NULL,
  CONSTRAINT pago_cuenta_pkey PRIMARY KEY (empresa_id, pago_id),
  CONSTRAINT pago_cuenta_pago_fkey FOREIGN KEY (pago_id, empresa_id) REFERENCES pago_de_comprobante (id, empresa_id),
  CONSTRAINT pago_cuenta_cuenta_fkey FOREIGN KEY (cuenta_id, empresa_id) REFERENCES cuenta_bancaria_del_proveedor (id, empresa_id)
);

-- 3. Rebote y reenvío.
CREATE TABLE rebote_de_pedido (
  empresa_id      uuid NOT NULL REFERENCES empresa (id),
  pedido_id       uuid NOT NULL,
  numero_de_envio integer NOT NULL CONSTRAINT rebote_envio_ck CHECK (numero_de_envio >= 1),
  registrado_en   timestamptz NOT NULL DEFAULT now(),
  -- Un envío rebota una sola vez: el mismo aviso repetido es la misma fila.
  CONSTRAINT rebote_de_pedido_pkey PRIMARY KEY (empresa_id, pedido_id, numero_de_envio),
  CONSTRAINT rebote_pedido_fkey FOREIGN KEY (pedido_id, empresa_id) REFERENCES pedido_de_pago (id, empresa_id)
);

CREATE TABLE reenvio_de_pedido (
  empresa_id      uuid NOT NULL REFERENCES empresa (id),
  pedido_id       uuid NOT NULL,
  numero_de_envio integer NOT NULL CONSTRAINT reenvio_numero_ck CHECK (numero_de_envio BETWEEN 2 AND 100),
  -- Por qué se vuelve a mandar: el anterior rebotó, o salió con «CBU pendiente» y ahora van los datos de transferencia.
  motivo          text NOT NULL CONSTRAINT reenvio_motivo_ck CHECK (motivo IN ('REBOTE', 'DATOS_DE_TRANSFERENCIA')),
  destinatario    text NOT NULL CONSTRAINT reenvio_destinatario_ck CHECK (destinatario = lower(btrim(destinatario)) AND char_length(destinatario) <= 254 AND destinatario ~ '^[!-~]+@[!-~]+$'),
  pedido_en       timestamptz NOT NULL DEFAULT now(),
  pedido_por      uuid NOT NULL REFERENCES persona (id),
  -- Doble clic o dos personas a la vez: un solo reenvío por número.
  CONSTRAINT reenvio_de_pedido_pkey PRIMARY KEY (empresa_id, pedido_id, numero_de_envio),
  CONSTRAINT reenvio_pedido_fkey FOREIGN KEY (pedido_id, empresa_id) REFERENCES pedido_de_pago (id, empresa_id)
);

-- El asunto con el que salió: el aviso de factura cambiada va con el mismo.
ALTER TABLE envio_de_pedido ADD COLUMN asunto text CONSTRAINT envio_asunto_ck CHECK (asunto IS NULL OR char_length(asunto) BETWEEN 1 AND 400);
ALTER TABLE envio_de_pedido ADD COLUMN numero_de_envio integer NOT NULL DEFAULT 1 CONSTRAINT envio_numero_de_envio_ck CHECK (numero_de_envio BETWEEN 1 AND 100);
CREATE UNIQUE INDEX envio_de_pedido_enviado_por_numero_uk ON envio_de_pedido (empresa_id, pedido_id, numero_de_envio) WHERE resultado = 'ENVIADO';
DROP INDEX envio_de_pedido_enviado_uk;
-- El aviso de rebote busca el envío por el identificador del proveedor de correo.
CREATE INDEX envio_de_pedido_proveedor_ix ON envio_de_pedido (id_del_proveedor) WHERE id_del_proveedor IS NOT NULL;

-- 4. El aviso a administración de que cambió una factura ya pedida: uno por cambio, y cada intento de mandarlo.
CREATE TABLE aviso_de_cambio (
  id             uuid NOT NULL DEFAULT uuidv7(),
  empresa_id     uuid NOT NULL REFERENCES empresa (id),
  pedido_id      uuid NOT NULL,
  comprobante_id uuid NOT NULL,
  tipo           text NOT NULL CONSTRAINT aviso_tipo_ck CHECK (tipo IN ('ANULADA', 'NOTA_PARCIAL', 'NOTA_TOTAL', 'PAGADA', 'PAGADA_PARCIAL')),
  firma          text NOT NULL CONSTRAINT aviso_firma_ck CHECK (char_length(firma) BETWEEN 1 AND 100),
  importe        numeric(18,2) NOT NULL CONSTRAINT aviso_importe_ck CHECK (importe > 0),
  nuevo          numeric(18,2) NOT NULL CONSTRAINT aviso_nuevo_ck CHECK (nuevo >= 0),
  total          numeric(18,2) NOT NULL CONSTRAINT aviso_total_ck CHECK (total >= 0),
  moneda         char(3) NOT NULL DEFAULT 'ARS' CONSTRAINT aviso_moneda_ck CHECK (moneda = 'ARS'),
  -- Administración ya había respondido el pedido con un archivo: el aviso sale igual y además queda la alerta.
  con_respuesta  boolean NOT NULL,
  registrado_en  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT aviso_de_cambio_pkey PRIMARY KEY (id),
  CONSTRAINT aviso_de_cambio_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT aviso_de_cambio_uno_uk UNIQUE (empresa_id, pedido_id, comprobante_id, firma),
  CONSTRAINT aviso_pedido_fkey FOREIGN KEY (pedido_id, empresa_id) REFERENCES pedido_de_pago (id, empresa_id),
  CONSTRAINT aviso_comprobante_fkey FOREIGN KEY (comprobante_id, empresa_id) REFERENCES comprobante_de_proveedor (id, empresa_id)
);
CREATE TABLE envio_de_aviso (
  empresa_id    uuid NOT NULL REFERENCES empresa (id),
  aviso_id      uuid NOT NULL,
  intento       integer NOT NULL CONSTRAINT envio_de_aviso_intento_ck CHECK (intento >= 1),
  resultado     text NOT NULL CONSTRAINT envio_de_aviso_resultado_ck CHECK (resultado IN ('ENVIADO', 'FALLO_DEFINITIVO', 'FALLO_REINTENTABLE')),
  registrado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT envio_de_aviso_pkey PRIMARY KEY (empresa_id, aviso_id, intento),
  CONSTRAINT envio_de_aviso_aviso_fkey FOREIGN KEY (aviso_id, empresa_id) REFERENCES aviso_de_cambio (id, empresa_id)
);
CREATE UNIQUE INDEX envio_de_aviso_enviado_uk ON envio_de_aviso (empresa_id, aviso_id) WHERE resultado = 'ENVIADO';
CREATE TRIGGER aviso_de_cambio_solo_insercion BEFORE UPDATE OR DELETE ON aviso_de_cambio FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER aviso_de_cambio_sin_truncate BEFORE TRUNCATE ON aviso_de_cambio FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER envio_de_aviso_solo_insercion BEFORE UPDATE OR DELETE ON envio_de_aviso FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER envio_de_aviso_sin_truncate BEFORE TRUNCATE ON envio_de_aviso FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
REVOKE ALL ON aviso_de_cambio, envio_de_aviso FROM PUBLIC;
GRANT SELECT ON aviso_de_cambio, envio_de_aviso TO pedernal_app;
GRANT INSERT (empresa_id, pedido_id, comprobante_id, tipo, firma, importe, nuevo, total, con_respuesta) ON aviso_de_cambio TO pedernal_app;
GRANT INSERT (empresa_id, aviso_id, intento, resultado) ON envio_de_aviso TO pedernal_app;
ALTER TABLE aviso_de_cambio ENABLE ROW LEVEL SECURITY;
ALTER TABLE aviso_de_cambio FORCE ROW LEVEL SECURITY;
ALTER TABLE envio_de_aviso ENABLE ROW LEVEL SECURITY;
ALTER TABLE envio_de_aviso FORCE ROW LEVEL SECURITY;
CREATE POLICY aviso_leer ON aviso_de_cambio FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY aviso_alta ON aviso_de_cambio FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY envio_de_aviso_leer ON envio_de_aviso FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY envio_de_aviso_alta ON envio_de_aviso FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));

-- 5. Al registrar el pago de una factura que está en un pedido activo, si ese pago es el del pedido (quién y cuándo lo dijo).
CREATE TABLE respuesta_de_pago_sobre_pedido (
  empresa_id     uuid NOT NULL REFERENCES empresa (id),
  pago_id        uuid NOT NULL,
  pedido_id      uuid NOT NULL,
  es_del_pedido  boolean NOT NULL,
  respondido_en  timestamptz NOT NULL DEFAULT now(),
  respondido_por uuid NOT NULL REFERENCES persona (id),
  CONSTRAINT respuesta_de_pago_sobre_pedido_pkey PRIMARY KEY (empresa_id, pago_id),
  CONSTRAINT respuesta_pago_pago_fkey FOREIGN KEY (pago_id, empresa_id) REFERENCES pago_de_comprobante (id, empresa_id),
  CONSTRAINT respuesta_pago_pedido_fkey FOREIGN KEY (pedido_id, empresa_id) REFERENCES pedido_de_pago (id, empresa_id)
);
CREATE TRIGGER respuesta_de_pago_solo_insercion BEFORE UPDATE OR DELETE ON respuesta_de_pago_sobre_pedido FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER respuesta_de_pago_sin_truncate BEFORE TRUNCATE ON respuesta_de_pago_sobre_pedido FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
REVOKE ALL ON respuesta_de_pago_sobre_pedido FROM PUBLIC;
GRANT SELECT ON respuesta_de_pago_sobre_pedido TO pedernal_app;
GRANT INSERT (empresa_id, pago_id, pedido_id, es_del_pedido, respondido_por) ON respuesta_de_pago_sobre_pedido TO pedernal_app;
ALTER TABLE respuesta_de_pago_sobre_pedido ENABLE ROW LEVEL SECURITY;
ALTER TABLE respuesta_de_pago_sobre_pedido FORCE ROW LEVEL SECURITY;
CREATE POLICY respuesta_de_pago_leer ON respuesta_de_pago_sobre_pedido FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY respuesta_de_pago_alta ON respuesta_de_pago_sobre_pedido FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND respondido_por = (SELECT app_persona_id()) AND empresa_operable(empresa_id));

--- Lo mismo para un «pago a cuenta»: una fila por cada factura pedida que ese pago imputa.
CREATE TABLE respuesta_de_pago_a_cuenta_sobre_pedido (
  empresa_id     uuid NOT NULL REFERENCES empresa (id),
  pago_id        uuid NOT NULL,
  comprobante_id uuid NOT NULL,
  pedido_id      uuid NOT NULL,
  es_del_pedido  boolean NOT NULL,
  respondido_en  timestamptz NOT NULL DEFAULT now(),
  respondido_por uuid NOT NULL REFERENCES persona (id),
  CONSTRAINT respuesta_de_pago_a_cuenta_sobre_pedido_pkey PRIMARY KEY (empresa_id, pago_id, comprobante_id),
  CONSTRAINT respuesta_a_cuenta_pago_fkey FOREIGN KEY (pago_id, empresa_id) REFERENCES pago_a_proveedor (id, empresa_id),
  CONSTRAINT respuesta_a_cuenta_factura_fkey FOREIGN KEY (pedido_id, comprobante_id, empresa_id) REFERENCES pedido_de_pago_factura (pedido_id, comprobante_id, empresa_id)
);
CREATE TRIGGER respuesta_a_cuenta_solo_insercion BEFORE UPDATE OR DELETE ON respuesta_de_pago_a_cuenta_sobre_pedido FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER respuesta_a_cuenta_sin_truncate BEFORE TRUNCATE ON respuesta_de_pago_a_cuenta_sobre_pedido FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
REVOKE ALL ON respuesta_de_pago_a_cuenta_sobre_pedido FROM PUBLIC;
GRANT SELECT ON respuesta_de_pago_a_cuenta_sobre_pedido TO pedernal_app;
GRANT INSERT (empresa_id, pago_id, comprobante_id, pedido_id, es_del_pedido, respondido_por) ON respuesta_de_pago_a_cuenta_sobre_pedido TO pedernal_app;
ALTER TABLE respuesta_de_pago_a_cuenta_sobre_pedido ENABLE ROW LEVEL SECURITY;
ALTER TABLE respuesta_de_pago_a_cuenta_sobre_pedido FORCE ROW LEVEL SECURITY;
CREATE POLICY respuesta_a_cuenta_leer ON respuesta_de_pago_a_cuenta_sobre_pedido FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY respuesta_a_cuenta_alta ON respuesta_de_pago_a_cuenta_sobre_pedido FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND respondido_por = (SELECT app_persona_id()) AND empresa_operable(empresa_id));

-- ---------------------------------------------------------------------------------------------
-- Invariantes por disparador
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION cuenta_bancaria_del_proveedor_validar_persona() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_persona uuid;
BEGIN
  v_persona := CASE TG_TABLE_NAME
    WHEN 'cuenta_bancaria_del_proveedor' THEN (to_jsonb(NEW) ->> 'cargado_por')::uuid
    WHEN 'confirmacion_de_cuenta' THEN (to_jsonb(NEW) ->> 'confirmado_por')::uuid
    WHEN 'problema_de_cuenta' THEN (to_jsonb(NEW) ->> 'registrado_por')::uuid
    ELSE (to_jsonb(NEW) ->> 'pedido_por')::uuid
  END;
  IF v_persona IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'lo registra la persona del contexto' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER cuenta_persona BEFORE INSERT ON cuenta_bancaria_del_proveedor FOR EACH ROW EXECUTE FUNCTION cuenta_bancaria_del_proveedor_validar_persona();
CREATE TRIGGER confirmacion_persona BEFORE INSERT ON confirmacion_de_cuenta FOR EACH ROW EXECUTE FUNCTION cuenta_bancaria_del_proveedor_validar_persona();
CREATE TRIGGER problema_persona BEFORE INSERT ON problema_de_cuenta FOR EACH ROW EXECUTE FUNCTION cuenta_bancaria_del_proveedor_validar_persona();
CREATE TRIGGER reenvio_persona BEFORE INSERT ON reenvio_de_pedido FOR EACH ROW EXECUTE FUNCTION cuenta_bancaria_del_proveedor_validar_persona();

-- Una factura no entra en un pedido si ya está en otro sin anular. Toma el MISMO bloqueo por factura que `pedido_factura_validar_alta` (0196); corre después de ella (orden alfabético).
CREATE FUNCTION pedido_factura_en_un_solo_pedido() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('pedido-de-factura:' || NEW.empresa_id::text || ':' || NEW.comprobante_id::text, 0));
  IF EXISTS (
    SELECT 1
      FROM public.pedido_de_pago_factura l
      JOIN public.pedido_de_pago p ON p.id = l.pedido_id AND p.empresa_id = l.empresa_id
     WHERE l.empresa_id = NEW.empresa_id AND l.comprobante_id = NEW.comprobante_id AND l.pedido_id <> NEW.pedido_id AND p.anula_a IS NULL
       AND NOT EXISTS (SELECT 1 FROM public.pedido_de_pago e WHERE e.empresa_id = p.empresa_id AND e.anula_a = p.id)
  ) THEN
    RAISE EXCEPTION 'la factura ya está en otro pedido sin anular' USING ERRCODE = '23505', CONSTRAINT = 'pedido_factura_en_un_solo_pedido';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER pedido_factura_zz_un_solo_pedido BEFORE INSERT ON pedido_de_pago_factura FOR EACH ROW EXECUTE FUNCTION pedido_factura_en_un_solo_pedido();

-- Un reenvío por rebote nace solo si el envío anterior rebotó; el de los datos de transferencia, solo si el pedido ya salió y ningún envío llevó una cuenta.
CREATE FUNCTION reenvio_de_pedido_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.motivo = 'REBOTE' AND NOT EXISTS (
    SELECT 1 FROM public.rebote_de_pedido r
     WHERE r.empresa_id = NEW.empresa_id AND r.pedido_id = NEW.pedido_id AND r.numero_de_envio = NEW.numero_de_envio - 1
  ) THEN
    RAISE EXCEPTION 'solo se reenvía un pedido cuyo envío anterior rebotó' USING ERRCODE = '23514';
  END IF;
  IF NEW.motivo = 'DATOS_DE_TRANSFERENCIA' AND (
    NOT EXISTS (SELECT 1 FROM public.envio_de_pedido e WHERE e.empresa_id = NEW.empresa_id AND e.pedido_id = NEW.pedido_id AND e.resultado = 'ENVIADO')
    OR EXISTS (SELECT 1 FROM public.pedido_cuenta c WHERE c.empresa_id = NEW.empresa_id AND c.pedido_id = NEW.pedido_id)
  ) THEN
    RAISE EXCEPTION 'los datos de transferencia se mandan a un pedido que salió sin ellos' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER reenvio_alta BEFORE INSERT ON reenvio_de_pedido FOR EACH ROW EXECUTE FUNCTION reenvio_de_pedido_validar_alta();

CREATE FUNCTION envio_de_pedido_validar_numero() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.numero_de_envio > 1 AND NOT EXISTS (
    SELECT 1 FROM public.reenvio_de_pedido r
     WHERE r.empresa_id = NEW.empresa_id AND r.pedido_id = NEW.pedido_id AND r.numero_de_envio = NEW.numero_de_envio
  ) THEN
    RAISE EXCEPTION 'ese número de envío no se pidió' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER envio_numero BEFORE INSERT ON envio_de_pedido FOR EACH ROW EXECUTE FUNCTION envio_de_pedido_validar_numero();

CREATE TRIGGER cuenta_bancaria_del_proveedor_solo_insercion BEFORE UPDATE OR DELETE ON cuenta_bancaria_del_proveedor FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER cuenta_bancaria_del_proveedor_sin_truncate BEFORE TRUNCATE ON cuenta_bancaria_del_proveedor FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER confirmacion_de_cuenta_solo_insercion BEFORE UPDATE OR DELETE ON confirmacion_de_cuenta FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER confirmacion_de_cuenta_sin_truncate BEFORE TRUNCATE ON confirmacion_de_cuenta FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER problema_de_cuenta_solo_insercion BEFORE UPDATE OR DELETE ON problema_de_cuenta FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER problema_de_cuenta_sin_truncate BEFORE TRUNCATE ON problema_de_cuenta FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER pedido_cuenta_solo_insercion BEFORE UPDATE OR DELETE ON pedido_cuenta FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER pedido_cuenta_sin_truncate BEFORE TRUNCATE ON pedido_cuenta FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER pago_cuenta_solo_insercion BEFORE UPDATE OR DELETE ON pago_cuenta FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER pago_cuenta_sin_truncate BEFORE TRUNCATE ON pago_cuenta FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER rebote_de_pedido_solo_insercion BEFORE UPDATE OR DELETE ON rebote_de_pedido FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER rebote_de_pedido_sin_truncate BEFORE TRUNCATE ON rebote_de_pedido FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER reenvio_de_pedido_solo_insercion BEFORE UPDATE OR DELETE ON reenvio_de_pedido FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER reenvio_de_pedido_sin_truncate BEFORE TRUNCATE ON reenvio_de_pedido FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

REVOKE ALL ON cuenta_bancaria_del_proveedor, confirmacion_de_cuenta, problema_de_cuenta, pedido_cuenta, pago_cuenta, rebote_de_pedido, reenvio_de_pedido FROM PUBLIC;
GRANT SELECT ON cuenta_bancaria_del_proveedor, confirmacion_de_cuenta, problema_de_cuenta, pedido_cuenta, pago_cuenta, rebote_de_pedido, reenvio_de_pedido TO pedernal_app;
GRANT INSERT (id, empresa_id, proveedor_id, moneda, version, titular, cuit_titular, banco, cbu, alias, cargado_por) ON cuenta_bancaria_del_proveedor TO pedernal_app;
GRANT INSERT (empresa_id, cuenta_id, medio, contacto, como, atendio, hablado_el, origen_del_contacto, detalle_del_origen, contacto_anterior, confirmado_por) ON confirmacion_de_cuenta TO pedernal_app;
GRANT INSERT (empresa_id, cuenta_id, avisado_por, detalle, registrado_por) ON problema_de_cuenta TO pedernal_app;
GRANT INSERT (empresa_id, pedido_id, numero_de_envio, cuenta_id) ON pedido_cuenta TO pedernal_app;
GRANT INSERT (empresa_id, pago_id, cuenta_id) ON pago_cuenta TO pedernal_app;
GRANT INSERT (empresa_id, pedido_id, numero_de_envio) ON rebote_de_pedido TO pedernal_app;
GRANT INSERT (empresa_id, pedido_id, numero_de_envio, motivo, destinatario, pedido_por) ON reenvio_de_pedido TO pedernal_app;
GRANT INSERT (numero_de_envio, asunto) ON envio_de_pedido TO pedernal_app;

ALTER TABLE cuenta_bancaria_del_proveedor ENABLE ROW LEVEL SECURITY;
ALTER TABLE cuenta_bancaria_del_proveedor FORCE ROW LEVEL SECURITY;
ALTER TABLE confirmacion_de_cuenta ENABLE ROW LEVEL SECURITY;
ALTER TABLE confirmacion_de_cuenta FORCE ROW LEVEL SECURITY;
ALTER TABLE problema_de_cuenta ENABLE ROW LEVEL SECURITY;
ALTER TABLE problema_de_cuenta FORCE ROW LEVEL SECURITY;
ALTER TABLE pedido_cuenta ENABLE ROW LEVEL SECURITY;
ALTER TABLE pedido_cuenta FORCE ROW LEVEL SECURITY;
ALTER TABLE pago_cuenta ENABLE ROW LEVEL SECURITY;
ALTER TABLE pago_cuenta FORCE ROW LEVEL SECURITY;
ALTER TABLE rebote_de_pedido ENABLE ROW LEVEL SECURITY;
ALTER TABLE rebote_de_pedido FORCE ROW LEVEL SECURITY;
ALTER TABLE reenvio_de_pedido ENABLE ROW LEVEL SECURITY;
ALTER TABLE reenvio_de_pedido FORCE ROW LEVEL SECURITY;
CREATE POLICY cuenta_leer ON cuenta_bancaria_del_proveedor FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY cuenta_alta ON cuenta_bancaria_del_proveedor FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND cargado_por = (SELECT app_persona_id()) AND empresa_operable(empresa_id));
CREATE POLICY confirmacion_leer ON confirmacion_de_cuenta FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY confirmacion_alta ON confirmacion_de_cuenta FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND confirmado_por = (SELECT app_persona_id()) AND empresa_operable(empresa_id));
CREATE POLICY problema_leer ON problema_de_cuenta FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY problema_alta ON problema_de_cuenta FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND registrado_por = (SELECT app_persona_id()) AND empresa_operable(empresa_id));
CREATE POLICY pedido_cuenta_leer ON pedido_cuenta FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY pedido_cuenta_alta ON pedido_cuenta FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY pago_cuenta_leer ON pago_cuenta FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY pago_cuenta_alta ON pago_cuenta FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY rebote_leer ON rebote_de_pedido FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY rebote_alta ON rebote_de_pedido FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY reenvio_leer ON reenvio_de_pedido FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY reenvio_alta ON reenvio_de_pedido FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND pedido_por = (SELECT app_persona_id()) AND empresa_operable(empresa_id));

-- La puerta del aviso de rebote (sin contexto de empresa): cuatro columnas, y solo la fila del identificador que la lectura fija en su transacción.
GRANT SELECT (empresa_id, pedido_id, numero_de_envio, id_del_proveedor) ON envio_de_pedido TO pedernal_publico;
CREATE POLICY envio_publico_por_id ON envio_de_pedido FOR SELECT TO pedernal_publico
  USING (id_del_proveedor IS NOT NULL AND id_del_proveedor = current_setting('app.id_de_envio', true));
