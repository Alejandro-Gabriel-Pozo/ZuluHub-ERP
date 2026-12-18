-- 0206_respuestas_de_pedidos: las RESPUESTAS por correo a un pedido de pago (Compras; tramo 4, C2 del circuito de pagos a proveedores). Administración responde al correo del pedido (Reply-To con el token del pedido, 0196) y Resend entrega
-- el correo recibido por un webhook SIN sesión ni contexto de empresa: la ruta verifica la firma (Svix), busca el pedido por el token con la PUERTA PÚBLICA (esta migración) y recién entonces escribe con el contexto de sistema de ESA empresa.
-- Decisiones del dueño (18/12/2026, vía Padre): una respuesta de otra dirección que la del destinatario es DUDOSA y queda SIN_ASIGNAR (visible a gerente y administrador); un correo sin token válido no tiene empresa y se descarta (sin fila).
-- ADITIVA: una tabla nueva, una política y una concesión por columna sobre `pedido_de_pago` para el rol público; ninguna columna, función ni fila existente se toca. Reversión aparte (`migraciones/reversiones/0206_revertir_respuestas_de_pedidos.sql`; FRENA con filas).
--  * NINGUNA función SECURITY DEFINER (`contexto_firmado` es la única, un test lo exige): la búsqueda sin contexto sigue el patrón de la carta y el portal (0043, 0078): el rol `pedernal_publico` (NOLOGIN, solo lectura, sin contexto) lee cuatro
--    columnas de `pedido_de_pago` bajo una política que mira `app.token_de_pedido` (lo fija la lectura dentro de su transacción con set_config(…, true)); sin ese valor, o con otro, no hay filas. El token es único en toda la base (0196, 128 bits).
--  * Solo inserción, INSERT por columna, RLS activa y forzada; nadie recibe UPDATE, DELETE ni TRUNCATE. El mismo correo repetido (el webhook se reintenta) es la misma fila: única `(empresa_id, mensaje_externo)`; el caso de uso usa ON CONFLICT DO NOTHING.
--  * El ESTADO lo decide la base, no el caso de uso (disparador): ASIGNADA si y solo si el remitente es el destinatario del pedido (misma empresa), SIN_ASIGNAR en otro caso. Solo se acepta una respuesta a un pedido ORIGINAL (no al espejo de una anulación).
--  * Datos externos: los campos declaran lo PERMITIDO (remitente: dirección en minúsculas, ASCII imprimible; asunto: texto de una línea del catálogo; cuerpo: sin controles salvo salto de línea y tabulación). El caso de uso NORMALIZA antes de insertar
--    (un correo con un asunto raro no puede hacer fallar el INSERT y que el proveedor reintente para siempre). El cuerpo se muestra siempre como texto, nunca como HTML. Sin persona: la escribe el sistema; el caso de uso audita en la misma transacción.
--  * UUID v7 (regla desde 0180). El archivo a los 30 días NO es una tabla: se calcula por `recibida_en` en la consulta (nada que borrar). Los adjuntos del correo recibido van en otra migración (C3).
-- DEPENDE de 0001, 0007 (`pedernal_publico`), 0025, 0196 (`pedido_de_pago`, su token y su destinatario); se comprueba al empezar. Solo corre contra el Postgres local de las pruebas; nunca contra Neon (la aplica `migrar.yml`).
DO $$
BEGIN
  IF to_regclass('public.pedido_de_pago') IS NULL OR to_regclass('public.empresa') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pedernal_publico') OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pedernal_app')
     OR to_regprocedure('public.app_empresa_id()') IS NULL OR to_regprocedure('public.solo_insercion()') IS NULL OR to_regprocedure('public.empresa_operable(uuid)') IS NULL
     OR to_regprocedure('public.texto_de_catalogo_valido(text, integer)') IS NULL OR to_regprocedure('pg_catalog.uuidv7()') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public.pedido_de_pago'::regclass AND attname = 'token_de_respuesta' AND NOT attisdropped)
     OR NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public.pedido_de_pago'::regclass AND attname = 'anula_a' AND NOT attisdropped)
     OR NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public.pedido_de_pago'::regclass AND attname = 'destinatario' AND NOT attisdropped) THEN
    RAISE EXCEPTION 'las respuestas de pedidos requieren 0001, 0007, 0025 y 0196 aplicadas antes y Postgres 18 (uuidv7)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.respuesta_de_pedido') IS NOT NULL THEN
    RAISE EXCEPTION 'las respuestas de pedidos nacen en 0206: la tabla ya existe (alguien la creó a mano); hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE respuesta_de_pedido (
  id               uuid NOT NULL DEFAULT uuidv7(),
  empresa_id       uuid NOT NULL REFERENCES empresa (id),
  pedido_id        uuid NOT NULL,
  mensaje_externo  text NOT NULL CONSTRAINT respuesta_mensaje_ck CHECK (mensaje_externo ~ '^[A-Za-z0-9_.:-]{1,200}$'),
  remitente        text NOT NULL CONSTRAINT respuesta_remitente_ck CHECK (remitente = lower(btrim(remitente)) AND char_length(remitente) <= 254 AND remitente ~ '^[!-~]+@[!-~]+$'),
  asunto           text CONSTRAINT respuesta_asunto_ck CHECK (asunto IS NULL OR texto_de_catalogo_valido(asunto, 300)),
  cuerpo           text CONSTRAINT respuesta_cuerpo_ck CHECK (cuerpo IS NULL OR (char_length(cuerpo) <= 20000 AND cuerpo ~ '^[\t\n\x20-\x7e\u00a0-\U0010ffff]*$')),
  estado           text NOT NULL CONSTRAINT respuesta_estado_ck CHECK (estado IN ('ASIGNADA', 'SIN_ASIGNAR')),
  recibida_en      timestamptz NOT NULL,
  registrado_en    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT respuesta_de_pedido_pkey PRIMARY KEY (id),
  CONSTRAINT respuesta_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT respuesta_mensaje_uk UNIQUE (empresa_id, mensaje_externo),
  CONSTRAINT respuesta_pedido_fkey FOREIGN KEY (pedido_id, empresa_id) REFERENCES pedido_de_pago (id, empresa_id)
);
CREATE INDEX respuesta_pedido_ix ON respuesta_de_pedido (empresa_id, pedido_id, recibida_en DESC, id);
CREATE INDEX respuesta_sin_asignar_ix ON respuesta_de_pedido (empresa_id, recibida_en DESC, id) WHERE estado = 'SIN_ASIGNAR';

-- El estado lo decide la base (la regla del dueño no puede depender del caso de uso): ASIGNADA si y solo si el remitente es el destinatario del pedido ORIGINAL de la misma empresa.
CREATE FUNCTION respuesta_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_pedido public.pedido_de_pago%ROWTYPE;
BEGIN
  SELECT * INTO v_pedido FROM public.pedido_de_pago WHERE id = NEW.pedido_id AND empresa_id = NEW.empresa_id;
  IF NOT FOUND OR v_pedido.anula_a IS NOT NULL THEN
    RAISE EXCEPTION 'la respuesta es a un pedido original de la empresa' USING ERRCODE = '23514';
  END IF;
  IF NEW.estado IS DISTINCT FROM (CASE WHEN NEW.remitente = v_pedido.destinatario THEN 'ASIGNADA' ELSE 'SIN_ASIGNAR' END) THEN
    RAISE EXCEPTION 'el estado de la respuesta lo decide la base: ASIGNADA solo si el remitente es el destinatario del pedido' USING ERRCODE = '23514', CONSTRAINT = 'respuesta_estado_regla';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER respuesta_alta BEFORE INSERT ON respuesta_de_pedido FOR EACH ROW EXECUTE FUNCTION respuesta_validar_alta();
CREATE TRIGGER respuesta_solo_insercion BEFORE UPDATE OR DELETE ON respuesta_de_pedido FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER respuesta_sin_truncate BEFORE TRUNCATE ON respuesta_de_pedido FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

-- ---------------------------------------------------------------------------------------------
-- Privilegios por columna (sin UPDATE ni DELETE) y RLS activa y forzada
-- ---------------------------------------------------------------------------------------------
REVOKE ALL ON respuesta_de_pedido FROM PUBLIC;
GRANT SELECT ON respuesta_de_pedido TO pedernal_app;
GRANT INSERT (id, empresa_id, pedido_id, mensaje_externo, remitente, asunto, cuerpo, estado, recibida_en) ON respuesta_de_pedido TO pedernal_app;
ALTER TABLE respuesta_de_pedido ENABLE ROW LEVEL SECURITY;
ALTER TABLE respuesta_de_pedido FORCE ROW LEVEL SECURITY;
CREATE POLICY respuesta_leer ON respuesta_de_pedido FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY respuesta_alta ON respuesta_de_pedido FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));

-- LA PUERTA PÚBLICA: buscar el pedido por el token de la dirección de respuesta, sin contexto de empresa. Cuatro columnas y una política por el valor exacto del token; el pedido espejo (anula_a no nulo) no se ve.
GRANT SELECT (id, empresa_id, token_de_respuesta, anula_a) ON pedido_de_pago TO pedernal_publico;
CREATE POLICY pedido_publico_por_token ON pedido_de_pago FOR SELECT TO pedernal_publico
  USING (anula_a IS NULL AND token_de_respuesta = current_setting('app.token_de_pedido', true));
