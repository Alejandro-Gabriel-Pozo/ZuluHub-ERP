-- 0280_adjuntos_de_respuestas: los ARCHIVOS que llegan adjuntos a una respuesta por correo a un pedido de pago (Compras; etapa 0 del plan de pagos aprobado por el dueño el 25/12/2026: «que no se pierdan»). Hasta ahora el sistema no los leía y el proveedor de correo
-- los conserva unos 30 días. Se guardan en el almacén y acá queda una fila por adjunto: GUARDADO o RECHAZADO con su motivo (nada se pierde en silencio).
--  * `correo_sin_pedido` (dueño, 25/12/2026: también se guarda lo que llega SIN dirección de pedido): solo para un despliegue cuya recepción es de UNA empresa, declarada en su configuración; sin esa declaración nada entra acá. Un adjunto viene de una respuesta o de un
--    correo sin pedido (exactamente uno).
-- ADITIVA: tres tablas nuevas; ninguna columna, función ni fila existente se toca. Reversión aparte (`migraciones/reversiones/0280_revertir_adjuntos_de_respuestas.sql`; FRENA con filas).
--  * Solo inserción, INSERT por columna, RLS activa y forzada; nadie recibe UPDATE, DELETE ni TRUNCATE. Todo por empresa: la clave foránea es compuesta con la respuesta de la MISMA empresa.
--  * Idempotencia: única `(empresa_id, respuesta_id, id_externo)`; el trabajo que los baja usa ON CONFLICT DO NOTHING. La clave del objeto sale de la empresa, la respuesta y el CONTENIDO: repetir la bajada no deja un segundo objeto.
--  * Admite además Word (.docx) sin macros (dueño, 25/12/2026); lo revisa el código antes de guardar. Los adjuntos de facturas y pagos (0195) NO cambian.
--  * `revision_de_adjuntos` marca que una respuesta ya se revisó entera (también si no traía nada): es lo que permite repasar las anteriores sin volver a pedirlas cada vez.
--  * UUID v7 (regla desde 0180). Sin persona: lo escribe el sistema; el caso de uso audita en la misma transacción.
-- DEPENDE de 0001, 0025 y 0206 (`respuesta_de_pedido`). Solo corre contra el Postgres local de las pruebas; nunca contra Neon (la aplica `migrar.yml`). El número es provisorio (lo renumera el orquestador al integrar).
DO $$
BEGIN
  IF to_regclass('public.respuesta_de_pedido') IS NULL OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pedernal_app')
     OR to_regprocedure('public.app_empresa_id()') IS NULL OR to_regprocedure('public.solo_insercion()') IS NULL OR to_regprocedure('public.empresa_operable(uuid)') IS NULL
     OR to_regprocedure('public.texto_de_catalogo_valido(text, integer)') IS NULL OR to_regprocedure('pg_catalog.uuidv7()') IS NULL THEN
    RAISE EXCEPTION 'los adjuntos de las respuestas requieren 0001, 0025 y 0206 aplicadas antes y Postgres 18 (uuidv7)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.adjunto_de_respuesta') IS NOT NULL OR to_regclass('public.revision_de_adjuntos') IS NOT NULL OR to_regclass('public.correo_sin_pedido') IS NOT NULL THEN
    RAISE EXCEPTION 'los adjuntos de las respuestas nacen en 0280: las tablas ya existen (alguien las creó a mano); hay que revisarlas antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE correo_sin_pedido (
  id               uuid NOT NULL DEFAULT uuidv7(),
  empresa_id       uuid NOT NULL REFERENCES empresa (id),
  mensaje_externo  text NOT NULL CONSTRAINT correo_sin_pedido_mensaje_ck CHECK (mensaje_externo ~ '^[A-Za-z0-9_.:-]{1,200}$'),
  remitente        text NOT NULL CONSTRAINT correo_sin_pedido_remitente_ck CHECK (remitente = lower(btrim(remitente)) AND char_length(remitente) <= 254 AND remitente ~ '^[!-~]+@[!-~]+$'),
  asunto           text CONSTRAINT correo_sin_pedido_asunto_ck CHECK (asunto IS NULL OR texto_de_catalogo_valido(asunto, 300)),
  cuerpo           text CONSTRAINT correo_sin_pedido_cuerpo_ck CHECK (cuerpo IS NULL OR (char_length(cuerpo) <= 20000 AND cuerpo ~ '^[\t\n\x20-\x7e\u00a0-\U0010ffff]*$')),
  autenticidad     text NOT NULL DEFAULT 'DESCONOCIDA' CONSTRAINT correo_sin_pedido_autenticidad_ck CHECK (autenticidad IN ('CONFIABLE', 'DUDOSA', 'DESCONOCIDA')),
  recibida_en      timestamptz NOT NULL,
  registrado_en    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT correo_sin_pedido_pkey PRIMARY KEY (id),
  CONSTRAINT correo_sin_pedido_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT correo_sin_pedido_mensaje_uk UNIQUE (empresa_id, mensaje_externo)
);
CREATE INDEX correo_sin_pedido_recibida_ix ON correo_sin_pedido (empresa_id, recibida_en DESC, id);

CREATE TABLE adjunto_de_respuesta (
  id                 uuid NOT NULL DEFAULT uuidv7(),
  empresa_id         uuid NOT NULL REFERENCES empresa (id),
  respuesta_id       uuid,
  correo_id          uuid,
  id_externo         text NOT NULL CONSTRAINT adjunto_de_respuesta_externo_ck CHECK (id_externo ~ '^[A-Za-z0-9_.:-]{1,200}$'),
  nombre             text NOT NULL CONSTRAINT adjunto_de_respuesta_nombre_ck CHECK (texto_de_catalogo_valido(nombre, 140)),
  -- Imágenes incrustadas en el cuerpo (logos, firmas): se guardan igual y la pantalla las pliega.
  incrustado         boolean NOT NULL,
  resultado          text NOT NULL CONSTRAINT adjunto_de_respuesta_resultado_ck CHECK (resultado IN ('GUARDADO', 'RECHAZADO')),
  motivo_de_rechazo  text CONSTRAINT adjunto_de_respuesta_motivo_ck CHECK (motivo_de_rechazo IS NULL OR motivo_de_rechazo IN ('FORMATO', 'TAMANO', 'MACROS', 'DANADO', 'CUPO')),
  tipo_de_contenido  text CONSTRAINT adjunto_de_respuesta_tipo_ck CHECK (tipo_de_contenido IS NULL OR tipo_de_contenido IN ('application/pdf', 'image/jpeg', 'image/png', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')),
  tamano_en_bytes    bigint CONSTRAINT adjunto_de_respuesta_tamano_ck CHECK (tamano_en_bytes IS NULL OR tamano_en_bytes BETWEEN 1 AND 10485760),
  huella_sha256      text CONSTRAINT adjunto_de_respuesta_huella_ck CHECK (huella_sha256 IS NULL OR huella_sha256 ~ '^[0-9a-f]{64}$'),
  clave_del_objeto   text,
  registrado_en      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT adjunto_de_respuesta_pkey PRIMARY KEY (id),
  CONSTRAINT adjunto_de_respuesta_origen_ck CHECK (num_nonnulls(respuesta_id, correo_id) = 1),
  CONSTRAINT adjunto_de_respuesta_correo_fkey FOREIGN KEY (correo_id, empresa_id) REFERENCES correo_sin_pedido (id, empresa_id),
  CONSTRAINT adjunto_de_respuesta_respuesta_fkey FOREIGN KEY (respuesta_id, empresa_id) REFERENCES respuesta_de_pedido (id, empresa_id),
  CONSTRAINT adjunto_de_respuesta_guardado_ck CHECK (
    (resultado = 'GUARDADO') = (motivo_de_rechazo IS NULL)
    AND (resultado = 'GUARDADO') = (tipo_de_contenido IS NOT NULL)
    AND (resultado = 'GUARDADO') = (tamano_en_bytes IS NOT NULL)
    AND (resultado = 'GUARDADO') = (huella_sha256 IS NOT NULL)
    AND (resultado = 'GUARDADO') = (clave_del_objeto IS NOT NULL)),
  -- Aislamiento por la base: la clave lleva la empresa, la respuesta y el contenido de la propia fila.
  CONSTRAINT adjunto_de_respuesta_clave_ck CHECK (clave_del_objeto IS NULL OR clave_del_objeto = 'recibidos/' || empresa_id::text || '/' || coalesce(respuesta_id, correo_id)::text || '/' || huella_sha256)
);

CREATE TABLE revision_de_adjuntos (
  empresa_id     uuid NOT NULL REFERENCES empresa (id),
  respuesta_id   uuid,
  correo_id      uuid,
  cantidad       integer NOT NULL CONSTRAINT revision_de_adjuntos_cantidad_ck CHECK (cantidad BETWEEN 0 AND 100),
  registrado_en  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT revision_de_adjuntos_origen_ck CHECK (num_nonnulls(respuesta_id, correo_id) = 1),
  CONSTRAINT revision_de_adjuntos_correo_fkey FOREIGN KEY (correo_id, empresa_id) REFERENCES correo_sin_pedido (id, empresa_id),
  CONSTRAINT revision_de_adjuntos_respuesta_fkey FOREIGN KEY (respuesta_id, empresa_id) REFERENCES respuesta_de_pedido (id, empresa_id)
);

CREATE UNIQUE INDEX adjunto_de_respuesta_uno_uk ON adjunto_de_respuesta (empresa_id, (coalesce(respuesta_id, correo_id)), id_externo);
CREATE UNIQUE INDEX revision_de_adjuntos_uno_uk ON revision_de_adjuntos (empresa_id, (coalesce(respuesta_id, correo_id)));

CREATE TRIGGER correo_sin_pedido_solo_insercion BEFORE UPDATE OR DELETE ON correo_sin_pedido FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER correo_sin_pedido_sin_truncate BEFORE TRUNCATE ON correo_sin_pedido FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER adjunto_de_respuesta_solo_insercion BEFORE UPDATE OR DELETE ON adjunto_de_respuesta FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER adjunto_de_respuesta_sin_truncate BEFORE TRUNCATE ON adjunto_de_respuesta FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER revision_de_adjuntos_solo_insercion BEFORE UPDATE OR DELETE ON revision_de_adjuntos FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER revision_de_adjuntos_sin_truncate BEFORE TRUNCATE ON revision_de_adjuntos FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

REVOKE ALL ON correo_sin_pedido, adjunto_de_respuesta, revision_de_adjuntos FROM PUBLIC;
GRANT SELECT ON correo_sin_pedido, adjunto_de_respuesta, revision_de_adjuntos TO pedernal_app;
GRANT INSERT (id, empresa_id, mensaje_externo, remitente, asunto, cuerpo, autenticidad, recibida_en) ON correo_sin_pedido TO pedernal_app;
ALTER TABLE correo_sin_pedido ENABLE ROW LEVEL SECURITY;
ALTER TABLE correo_sin_pedido FORCE ROW LEVEL SECURITY;
CREATE POLICY correo_sin_pedido_leer ON correo_sin_pedido FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY correo_sin_pedido_alta ON correo_sin_pedido FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
GRANT INSERT (id, empresa_id, respuesta_id, correo_id, id_externo, nombre, incrustado, resultado, motivo_de_rechazo, tipo_de_contenido, tamano_en_bytes, huella_sha256, clave_del_objeto) ON adjunto_de_respuesta TO pedernal_app;
GRANT INSERT (empresa_id, respuesta_id, correo_id, cantidad) ON revision_de_adjuntos TO pedernal_app;
ALTER TABLE adjunto_de_respuesta ENABLE ROW LEVEL SECURITY;
ALTER TABLE adjunto_de_respuesta FORCE ROW LEVEL SECURITY;
ALTER TABLE revision_de_adjuntos ENABLE ROW LEVEL SECURITY;
ALTER TABLE revision_de_adjuntos FORCE ROW LEVEL SECURITY;
CREATE POLICY adjunto_de_respuesta_leer ON adjunto_de_respuesta FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY adjunto_de_respuesta_alta ON adjunto_de_respuesta FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY revision_de_adjuntos_leer ON revision_de_adjuntos FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY revision_de_adjuntos_alta ON revision_de_adjuntos FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
