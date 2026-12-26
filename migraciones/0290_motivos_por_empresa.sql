-- 0290_motivos_por_empresa (M0): los motivos de negocio son listas de CADA empresa (dueño, 25/12/2026). Solo agrega: el catálogo global de listas y tipos, la tabla de motivos por empresa, su siembra
-- («Otro» en cada lista, para las empresas que ya existen y las nuevas) y la función que valida el motivo que guarda una operación. Ninguna operación lo usa todavía y no toca filas existentes.
-- Reglas: nunca se borra; el texto se corrige, el TIPO (lo que el motivo hace) no cambia; «Otro» siempre activo y pide detalle; no hay dos motivos activos con el mismo texto en una lista; no se
-- desactiva el último activo de un tipo que el sistema necesita; la operación guarda el motivo y el texto del momento.
-- Número PROVISORIO: lo asigna el orquestador al integrar.
-- Reversión: `migraciones/reversiones/0290_revertir_motivos_por_empresa.sql` (FRENA si alguna empresa cargó o cambió un motivo).
DO $$
BEGIN
  IF to_regclass('public.empresa') IS NULL OR to_regprocedure('public.solo_insercion()') IS NULL OR to_regprocedure('public.fijar_version_y_fecha()') IS NULL
     OR to_regprocedure('public.app_empresa_id()') IS NULL OR to_regprocedure('public.plataforma_actor_vigente()') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pedernal_plataforma_lectura') OR NOT EXISTS (SELECT 1 FROM pg_collation WHERE collname = 'valor_de_lista_nombre_ci') THEN
    RAISE EXCEPTION '0290 necesita 0001, 0004, 0027 y 0164 aplicadas antes' USING ERRCODE = '55000';
  END IF;
END
$$;

-- El catálogo del SISTEMA: qué listas hay y qué tipos admite cada una. Agregar una lista o un tipo es agregar filas. `de_otro`: el tipo que tiene el «Otro» de la lista (el más prudente).
CREATE TABLE motivo_tipo (
  lista     text NOT NULL CONSTRAINT motivo_tipo_lista_ck CHECK (lista ~ '^[A-Z][A-Z_]{1,39}$'),
  tipo      text NOT NULL CONSTRAINT motivo_tipo_tipo_ck CHECK (tipo ~ '^[A-Z][A-Z_]{1,39}$'),
  necesario boolean NOT NULL,
  de_otro   boolean NOT NULL DEFAULT false,
  CONSTRAINT motivo_tipo_pkey PRIMARY KEY (lista, tipo)
);
CREATE UNIQUE INDEX motivo_tipo_de_otro_uk ON motivo_tipo (lista) WHERE de_otro;
INSERT INTO motivo_tipo (lista, tipo, necesario, de_otro) VALUES
  ('ANULAR_ENVIADO', 'CORRECCION_DE_CARGA', true, false),
  ('ANULAR_ENVIADO', 'NO_SE_PREPARO_O_VOLVIO', true, false),
  ('ANULAR_ENVIADO', 'SE_PERDIO_O_SE_CONSUMIO', true, true),
  ('ANULAR_TICKET', 'CORRECCION_DE_CARGA', true, false),
  ('ANULAR_TICKET', 'VOLVIO', true, false),
  ('ANULAR_TICKET', 'SE_PERDIO', true, true),
  ('CERRAR_SIN_COBRAR', 'PAGA_DESPUES', true, false),
  ('CERRAR_SIN_COBRAR', 'SE_FUE_SIN_PAGAR', true, true),
  ('DAR_POR_PERDIDA', 'PERDIDA', true, true);
CREATE TRIGGER motivo_tipo_solo_insercion BEFORE UPDATE OR DELETE ON motivo_tipo FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER motivo_tipo_sin_truncate BEFORE TRUNCATE ON motivo_tipo FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

CREATE TABLE motivo (
  id             uuid NOT NULL DEFAULT uuidv7(),
  empresa_id     uuid NOT NULL,
  lista          text NOT NULL,
  tipo           text NOT NULL,
  texto          text NOT NULL,
  activo         boolean NOT NULL DEFAULT true,
  fijo           boolean NOT NULL DEFAULT false,   -- el «Otro» de la lista
  orden          smallint NOT NULL DEFAULT 0,
  version        integer NOT NULL DEFAULT 1,
  creado_por     uuid,                             -- nulo: lo sembró el sistema
  creado_en      timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT motivo_pkey PRIMARY KEY (empresa_id, id),
  CONSTRAINT motivo_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT motivo_tipo_fkey FOREIGN KEY (lista, tipo) REFERENCES motivo_tipo (lista, tipo),
  CONSTRAINT motivo_texto_ck CHECK (
    texto = btrim(texto) AND char_length(texto) BETWEEN 1 AND 60
    AND texto ~ '^[A-Za-zÀ-ÖØ-öø-ÿ0-9 .,;:!?¿¡()/%$#&''"°ºª+*_-]+$'
  ),
  CONSTRAINT motivo_fijo_ck CHECK (NOT fijo OR activo),
  CONSTRAINT motivo_orden_ck CHECK (orden >= 0)
);
CREATE UNIQUE INDEX motivo_texto_activo_uk ON motivo (empresa_id, lista, texto COLLATE valor_de_lista_nombre_ci) WHERE activo;
CREATE UNIQUE INDEX motivo_fijo_uk ON motivo (empresa_id, lista) WHERE fijo;

CREATE FUNCTION motivo_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.lista IS DISTINCT FROM OLD.lista
     OR NEW.tipo IS DISTINCT FROM OLD.tipo OR NEW.fijo IS DISTINCT FROM OLD.fijo OR NEW.creado_por IS DISTINCT FROM OLD.creado_por
     OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'de un motivo solo cambian el texto, si está activo y el orden'
      USING ERRCODE = '23514', CONSTRAINT = 'motivo_inmutable';
  END IF;
  IF OLD.fijo AND (NEW.texto IS DISTINCT FROM OLD.texto OR NEW.activo IS DISTINCT FROM OLD.activo) THEN
    RAISE EXCEPTION '«Otro» no se renombra ni se desactiva'
      USING ERRCODE = '23514', CONSTRAINT = 'motivo_otro_fijo';
  END IF;
  IF OLD.activo AND NOT NEW.activo AND EXISTS (SELECT 1 FROM public.motivo_tipo t WHERE t.lista = OLD.lista AND t.tipo = OLD.tipo AND t.necesario) THEN
    -- Candado por empresa y lista: dos personas desactivando los dos últimos a la vez se turnan y la segunda ve lo que dejó la primera.
    PERFORM pg_advisory_xact_lock(hashtextextended('motivo:' || OLD.empresa_id::text || ':' || OLD.lista, 0));
    IF NOT EXISTS (SELECT 1 FROM public.motivo m WHERE m.empresa_id = OLD.empresa_id AND m.lista = OLD.lista AND m.tipo = OLD.tipo AND m.activo AND m.id <> OLD.id) THEN
      RAISE EXCEPTION 'tiene que quedar al menos un motivo activo de este tipo'
        USING ERRCODE = '23514', CONSTRAINT = 'motivo_ultimo_del_tipo';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER motivo_cambio BEFORE UPDATE ON motivo FOR EACH ROW EXECUTE FUNCTION motivo_validar_cambio();
CREATE TRIGGER motivo_version BEFORE UPDATE ON motivo FOR EACH ROW EXECUTE FUNCTION fijar_version_y_fecha();
CREATE TRIGGER motivo_sin_borrado BEFORE DELETE ON motivo FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER motivo_sin_truncate BEFORE TRUNCATE ON motivo FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

-- El motivo que guarda una operación, en una sola función para todas. Argumentos: la lista, la columna con el texto del momento y la columna del detalle. Sin `motivo_id` no controla nada (las filas
-- anteriores y lo que todavía no usa la lista). Toma el motivo con candado compartido: no se desactiva entre mirarlo y guardar.
CREATE FUNCTION motivo_validar_uso() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_fila jsonb := to_jsonb(NEW);
  v_motivo record;
BEGIN
  IF v_fila ->> 'motivo_id' IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT m.lista, m.texto, m.activo, m.fijo INTO v_motivo
    FROM public.motivo m
   WHERE m.empresa_id = (v_fila ->> 'empresa_id')::uuid AND m.id = (v_fila ->> 'motivo_id')::uuid
     FOR SHARE;
  IF NOT FOUND OR v_motivo.lista <> TG_ARGV[0] OR NOT v_motivo.activo THEN
    RAISE EXCEPTION 'el motivo no es de esta empresa y de esta lista, o está desactivado'
      USING ERRCODE = '23514', CONSTRAINT = 'motivo_no_disponible';
  END IF;
  IF v_fila ->> TG_ARGV[1] IS DISTINCT FROM v_motivo.texto THEN
    RAISE EXCEPTION 'el texto guardado tiene que ser el del motivo'
      USING ERRCODE = '23514', CONSTRAINT = 'motivo_texto_del_momento';
  END IF;
  IF v_motivo.fijo AND coalesce(btrim(v_fila ->> TG_ARGV[2]), '') = '' THEN
    RAISE EXCEPTION '«Otro» pide el detalle'
      USING ERRCODE = '23514', CONSTRAINT = 'motivo_sin_detalle';
  END IF;
  RETURN NEW;
END
$$;

-- El «Otro» de cada lista. Repetible. Se llama al crear una empresa (quien la crea es la plataforma: sin SECURITY DEFINER) y acá para las que ya existen.
CREATE FUNCTION motivo_sembrar_otro() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  INSERT INTO public.motivo (empresa_id, lista, tipo, texto, fijo)
  SELECT NEW.id, t.lista, t.tipo, 'Otro', true FROM public.motivo_tipo t WHERE t.de_otro
  ON CONFLICT DO NOTHING;
  RETURN NULL;
END
$$;
CREATE TRIGGER empresa_sembrar_motivos AFTER INSERT ON empresa FOR EACH ROW EXECUTE FUNCTION motivo_sembrar_otro();

-- Las empresas que ya existen (antes de activar la seguridad por fila). Solo agrega filas en `motivo`.
INSERT INTO motivo (empresa_id, lista, tipo, texto, fijo)
SELECT e.id, t.lista, t.tipo, 'Otro', true FROM empresa e CROSS JOIN motivo_tipo t WHERE t.de_otro
ON CONFLICT DO NOTHING;

REVOKE ALL ON motivo_tipo, motivo FROM PUBLIC;
GRANT SELECT ON motivo_tipo TO pedernal_app, pedernal_plataforma;
ALTER TABLE motivo_tipo ENABLE ROW LEVEL SECURITY;
ALTER TABLE motivo_tipo FORCE ROW LEVEL SECURITY;
CREATE POLICY motivo_tipo_leer ON motivo_tipo FOR SELECT TO pedernal_app, pedernal_plataforma USING (true);
CREATE POLICY motivo_tipo_plataforma_con_actor ON motivo_tipo AS RESTRICTIVE FOR SELECT TO pedernal_plataforma USING ((SELECT plataforma_actor_vigente()));
-- El rol de solo lectura de la consola (0164) lee lo mismo que la plataforma: el catálogo del sistema, con las mismas dos políticas.
GRANT SELECT ON motivo_tipo TO pedernal_plataforma_lectura;
CREATE POLICY lectura_motivo_tipo_leer ON motivo_tipo FOR SELECT TO pedernal_plataforma_lectura USING (true);
CREATE POLICY lectura_motivo_tipo_plataforma_con_actor ON motivo_tipo AS RESTRICTIVE FOR SELECT TO pedernal_plataforma_lectura USING ((SELECT plataforma_actor_vigente()));

-- La plataforma solo SIEMBRA (al crear una empresa): los motivos son configuración del cliente y la consola no los lee.
GRANT SELECT ON motivo TO pedernal_app;
GRANT INSERT (id, empresa_id, lista, tipo, texto, orden, creado_por) ON motivo TO pedernal_app;
GRANT UPDATE (texto, activo, orden) ON motivo TO pedernal_app;
GRANT INSERT (empresa_id, lista, tipo, texto, fijo) ON motivo TO pedernal_plataforma;
ALTER TABLE motivo ENABLE ROW LEVEL SECURITY;
ALTER TABLE motivo FORCE ROW LEVEL SECURITY;
CREATE POLICY motivo_app_leer ON motivo FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY motivo_app_alta ON motivo FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY motivo_app_cambiar ON motivo FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id())) WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY motivo_plataforma_sembrar ON motivo FOR INSERT TO pedernal_plataforma WITH CHECK (fijo AND texto = 'Otro');
CREATE POLICY motivo_plataforma_admin_alta ON motivo AS RESTRICTIVE FOR INSERT TO pedernal_plataforma WITH CHECK ((SELECT admin_plataforma_con_rol(ARRAY['ADMIN'])));
