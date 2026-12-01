-- 0119_servicio_de_sucursal: el servicio del salón (abrir y cerrar el servicio; pedido del dueño del 27/11/2026 y respuestas del 30/11/2026 en `decisiones-del-dueno-2026-11.md`; diseño SAL-SRV).
-- Es ADITIVA y compatible hacia atrás: una tabla nueva y una columna NULA en `cuenta_consumo` y en `ticket` (lo anterior a esta migración queda en NULL: no se inventa un servicio para el pasado).
-- Ninguna fila existente cambia y ninguna función existente se reemplaza.
--
-- Un SERVICIO es un tramo de trabajo de una sucursal dentro de su jornada (almuerzo, tarde/noche): VARIOS por jornada, UNO SOLO ABIERTO a la vez por sucursal (lo garantiza la base con una única
-- parcial, no el programa). No se reabre: un error de dedo se corrige abriendo otro servicio. Cerrarlo exige que no quede ninguna cuenta con ancla (mesa) abierta en la sucursal: la regla la repite acá un
-- disparador porque es la red de seguridad de la carrera «abrir mesa ‖ cerrar servicio».
--
-- Reglas de esta migración (las mismas de 0001 a 0118):
--  * Su reversión es un script aparte, revisado y DESTRUCTIVO si hay datos: `migraciones/reversiones/0119_revertir_servicio_de_sucursal.sql`. El ejecutor no la aplica y frena si hay algún servicio.
--  * Ninguna función SECURITY DEFINER. Toda función fija `search_path = pg_catalog, public, pg_temp` y califica sus tablas con `public.`.
--  * Nadie recibe DELETE ni TRUNCATE (decisión 62); los disparadores los frenan aun al dueño de la base. INSERT y UPDATE van por columna. RLS activa y FORZADA; una política por comando.
--  * Toda única de una tabla con `empresa_id` lo incluye y toda clave foránea entre tablas de empresa es COMPUESTA.
--  * La persona que abre y la que cierra son la del contexto firmado (`app_persona_id()`), nunca la que mande el navegador.
--
-- Decisiones de diseño (probadas por `test/integracion/servicio-migracion.test.ts`):
--  V1. `servicio_un_abierto_uk`: a lo sumo UN servicio ABIERTO por (empresa, sucursal). Dos aperturas a la vez: la base deja pasar a una.
--  V2. `servicio_numero_uk`: el número es correlativo dentro de la jornada (empresa, sucursal, fecha de negocio); lo calcula el caso de uso y la única impide repetirlo.
--  V3. Un servicio CERRADO no admite ningún cambio y nunca vuelve a ABIERTO (D5: sin «reabrir»).
--  V4. `servicio_cierre_sin_mesas`: cerrar un servicio con alguna cuenta de la sucursal ABIERTA y con ancla se rechaza (D3).
--  V5. La cuenta y el ticket llevan `servicio_id` NULABLE con clave foránea compuesta (servicio, empresa, sucursal): un servicio de otra sucursal o de otra empresa no se puede poner. Se completa
--      al INSERTAR (el servidor, nunca el navegador) y la aplicación no recibe UPDATE sobre esa columna: no se cambia después.

DO $$
BEGIN
  IF to_regclass('public.cuenta_consumo') IS NULL OR to_regclass('public.ticket') IS NULL OR to_regclass('public.sucursal') IS NULL
     OR to_regclass('public.persona') IS NULL OR to_regclass('public.empresa') IS NULL
     OR to_regprocedure('public.fijar_version_y_fecha()') IS NULL OR to_regprocedure('public.empresa_operable(uuid)') IS NULL
     OR to_regprocedure('public.app_persona_id()') IS NULL OR to_regprocedure('public.app_empresa_id()') IS NULL THEN
    RAISE EXCEPTION 'el servicio requiere 0001, 0007 y 0028_ventas aplicadas antes (cuenta, ticket y funciones de contexto)'
      USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.servicio_de_sucursal') IS NOT NULL THEN
    RAISE EXCEPTION 'el servicio nace en 0119: la tabla servicio_de_sucursal ya existe (alguien la creó a mano); hay que revisarla antes de migrar'
      USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name IN ('cuenta_consumo', 'ticket') AND column_name = 'servicio_id') THEN
    RAISE EXCEPTION 'el servicio nace en 0119: la columna servicio_id ya existe (alguien la creó a mano); hay que revisarla antes de migrar'
      USING ERRCODE = '55000';
  END IF;
END
$$;

-- ---------------------------------------------------------------------------------------------
-- El servicio de una sucursal
-- ---------------------------------------------------------------------------------------------
CREATE TABLE servicio_de_sucursal (
  id             uuid NOT NULL DEFAULT gen_random_uuid(),   -- lo manda la app: es la idempotencia del alta
  empresa_id     uuid NOT NULL,
  sucursal_id    uuid NOT NULL,
  fecha_negocio  date NOT NULL,                 -- la de la jornada al abrirse (`jornadaPorReloj`); no cambia aunque el servicio cruce el corte
  numero         integer NOT NULL,              -- 1, 2, … dentro de la jornada
  estado         text NOT NULL DEFAULT 'ABIERTO',
  abierto_en     timestamptz NOT NULL,          -- el `ahora` de la aplicación, no now()
  abierto_por    uuid NOT NULL,
  cerrado_en     timestamptz,
  cerrado_por    uuid,
  creado_en      timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  version        integer NOT NULL DEFAULT 1,
  CONSTRAINT servicio_de_sucursal_pkey PRIMARY KEY (id),
  CONSTRAINT servicio_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT servicio_id_empresa_sucursal_uk UNIQUE (id, empresa_id, sucursal_id),
  CONSTRAINT servicio_numero_uk UNIQUE (empresa_id, sucursal_id, fecha_negocio, numero),
  CONSTRAINT servicio_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT servicio_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES sucursal (id, empresa_id),
  CONSTRAINT servicio_abierto_por_fkey FOREIGN KEY (abierto_por) REFERENCES persona (id),
  CONSTRAINT servicio_cerrado_por_fkey FOREIGN KEY (cerrado_por) REFERENCES persona (id),
  CONSTRAINT servicio_estado_ck CHECK (estado IN ('ABIERTO', 'CERRADO')),
  CONSTRAINT servicio_numero_ck CHECK (numero BETWEEN 1 AND 99),
  -- Una fecha civil razonable: un error de carga (año 0001 o 9999) no crea un servicio.
  CONSTRAINT servicio_fecha_ck CHECK (fecha_negocio BETWEEN date '2000-01-01' AND date '2200-12-31'),
  -- El estado manda sobre las marcas y cada marca va con su persona.
  CONSTRAINT servicio_estado_marcas_ck CHECK (
    (estado = 'CERRADO') = (cerrado_en IS NOT NULL)
    AND (cerrado_en IS NULL) = (cerrado_por IS NULL)
    AND (cerrado_en IS NULL OR cerrado_en >= abierto_en)
  )
);

-- A lo sumo UN servicio ABIERTO por sucursal (V1): la base decide la carrera de dos aperturas.
CREATE UNIQUE INDEX servicio_un_abierto_uk ON servicio_de_sucursal (empresa_id, sucursal_id) WHERE estado = 'ABIERTO';
-- La lista de servicios de una sucursal, la más reciente primero (paginada por cursor).
CREATE INDEX servicio_de_la_sucursal_idx ON servicio_de_sucursal (empresa_id, sucursal_id, abierto_en DESC, id DESC);

-- Al abrir: quien abre es la persona del contexto y nace ABIERTO sin marcas de cierre (los CHECK ya lo exigen; esto fija la persona).
CREATE FUNCTION servicio_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.estado <> 'ABIERTO' THEN
    RAISE EXCEPTION 'un servicio nace ABIERTO'
      USING ERRCODE = '23514', CONSTRAINT = 'servicio_nace_abierto';
  END IF;
  IF NEW.abierto_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el servicio lo abre la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'servicio_persona_del_contexto';
  END IF;
  RETURN NEW;
END
$$;

-- Inmutable siempre: quién y qué servicio es y quién lo abrió. CERRADO no admite NINGÚN cambio y la única transición es ABIERTO → CERRADO (V3).
CREATE FUNCTION servicio_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.fecha_negocio IS DISTINCT FROM OLD.fecha_negocio OR NEW.numero IS DISTINCT FROM OLD.numero
     OR NEW.abierto_en IS DISTINCT FROM OLD.abierto_en OR NEW.abierto_por IS DISTINCT FROM OLD.abierto_por
     OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'la identidad de un servicio no se puede cambiar'
      USING ERRCODE = '23514', CONSTRAINT = 'servicio_inmutable';
  END IF;
  IF OLD.estado = 'CERRADO' THEN
    RAISE EXCEPTION 'un servicio cerrado no se puede modificar ni reabrir'
      USING ERRCODE = '23514', CONSTRAINT = 'servicio_cerrado_congelado';
  END IF;
  IF NEW.estado <> 'CERRADO' THEN
    RAISE EXCEPTION 'transición de estado no permitida: % -> %', OLD.estado, NEW.estado
      USING ERRCODE = '23514', CONSTRAINT = 'servicio_transicion_invalida';
  END IF;
  IF NEW.cerrado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el servicio lo cierra la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'servicio_persona_del_contexto';
  END IF;
  RETURN NEW;
END
$$;

-- V4: al cerrar, la sucursal no puede tener ninguna cuenta ABIERTA con ancla (una mesa o una parte de una mesa dividida). Los casos de uso lo comprueban antes y devuelven la lista de mesas;
-- esto es la red de seguridad de la carrera con quien abre una mesa a la vez (los dos corren SERIALIZABLE).
CREATE FUNCTION servicio_cierre_sin_mesas() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.cuenta_consumo c
     WHERE c.empresa_id = NEW.empresa_id AND c.sucursal_id = NEW.sucursal_id AND c.estado = 'ABIERTA' AND c.ancla_tipo IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'no se cierra un servicio con mesas abiertas'
      USING ERRCODE = '23514', CONSTRAINT = 'servicio_cierre_sin_mesas';
  END IF;
  RETURN NEW;
END
$$;

-- Nadie borra un servicio ni lo vacía (ni el dueño de la base): se cierra, no se elimina.
CREATE FUNCTION servicio_no_se_borra() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  RAISE EXCEPTION 'un servicio no se borra'
    USING ERRCODE = '42501';
END
$$;

-- El orden de los BEFORE de un mismo evento es el alfabético: la validación antes de la versión.
CREATE TRIGGER servicio_alta BEFORE INSERT ON servicio_de_sucursal
  FOR EACH ROW EXECUTE FUNCTION servicio_validar_alta();
CREATE TRIGGER servicio_cambio BEFORE UPDATE ON servicio_de_sucursal
  FOR EACH ROW EXECUTE FUNCTION servicio_validar_cambio();
CREATE TRIGGER servicio_cierre BEFORE UPDATE ON servicio_de_sucursal
  FOR EACH ROW WHEN (NEW.estado = 'CERRADO' AND OLD.estado = 'ABIERTO') EXECUTE FUNCTION servicio_cierre_sin_mesas();
CREATE TRIGGER servicio_version BEFORE UPDATE ON servicio_de_sucursal
  FOR EACH ROW EXECUTE FUNCTION fijar_version_y_fecha();
CREATE TRIGGER servicio_sin_borrar BEFORE DELETE ON servicio_de_sucursal
  FOR EACH ROW EXECUTE FUNCTION servicio_no_se_borra();
CREATE TRIGGER servicio_sin_truncate BEFORE TRUNCATE ON servicio_de_sucursal
  FOR EACH STATEMENT EXECUTE FUNCTION servicio_no_se_borra();

-- ---------------------------------------------------------------------------------------------
-- Lo que cuelga del servicio (V5): la cuenta y el ticket, con clave foránea compuesta (servicio, empresa, sucursal)
-- ---------------------------------------------------------------------------------------------
ALTER TABLE cuenta_consumo ADD COLUMN servicio_id uuid;
ALTER TABLE cuenta_consumo ADD CONSTRAINT cuenta_servicio_fkey
  FOREIGN KEY (servicio_id, empresa_id, sucursal_id) REFERENCES servicio_de_sucursal (id, empresa_id, sucursal_id);
ALTER TABLE ticket ADD COLUMN servicio_id uuid;
ALTER TABLE ticket ADD CONSTRAINT ticket_servicio_fkey
  FOREIGN KEY (servicio_id, empresa_id, sucursal_id) REFERENCES servicio_de_sucursal (id, empresa_id, sucursal_id);
CREATE INDEX cuenta_del_servicio_idx ON cuenta_consumo (empresa_id, servicio_id) WHERE servicio_id IS NOT NULL;
CREATE INDEX ticket_del_servicio_idx ON ticket (empresa_id, servicio_id, emitido_en DESC, id DESC) WHERE servicio_id IS NOT NULL;

-- ---------------------------------------------------------------------------------------------
-- Privilegios: por columna, y nadie recibe DELETE. Solo la aplicación (la plataforma, el grupo y los trabajos, nada).
-- ---------------------------------------------------------------------------------------------
REVOKE ALL ON servicio_de_sucursal FROM PUBLIC;
GRANT SELECT ON servicio_de_sucursal TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, fecha_negocio, numero, abierto_en, abierto_por) ON servicio_de_sucursal TO pedernal_app;
GRANT UPDATE (estado, cerrado_en, cerrado_por) ON servicio_de_sucursal TO pedernal_app;
-- `servicio_id` se escribe al INSERTAR (la cuenta al abrirse, el ticket al emitirse) y no se cambia después: no hay UPDATE sobre la columna.
GRANT INSERT (servicio_id) ON cuenta_consumo TO pedernal_app;
GRANT INSERT (servicio_id) ON ticket TO pedernal_app;

-- ---------------------------------------------------------------------------------------------
-- RLS: activa y forzada; sin política no hay acceso (el dueño de la base tampoco ve nada sin BYPASSRLS)
-- ---------------------------------------------------------------------------------------------
ALTER TABLE servicio_de_sucursal ENABLE ROW LEVEL SECURITY;
ALTER TABLE servicio_de_sucursal FORCE ROW LEVEL SECURITY;

CREATE POLICY servicio_app_leer ON servicio_de_sucursal FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY servicio_app_alta ON servicio_de_sucursal FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
-- `FOR SHARE` (quien abre una mesa) y `FOR UPDATE` (quien cierra) pasan por esta política.
CREATE POLICY servicio_app_cambiar ON servicio_de_sucursal FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
