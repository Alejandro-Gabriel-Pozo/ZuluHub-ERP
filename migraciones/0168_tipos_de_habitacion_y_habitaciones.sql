-- 0168_tipos_de_habitacion_y_habitaciones: los TIPOS de habitación y las HABITACIONES de una sucursal (primer tramo de Reservas; brief PR-RES-1 en el repositorio de documentos,
-- con el diseño de PR-RES-hotel-DISENO §3.1 y las respuestas T9, T11, T12, T13 y T14 de PR-RES-escenarios-operativos-tarifa-y-reserva; el encuadre, del brief fiscal §3.10).
-- Es ADITIVA: cuatro tablas nuevas, ninguna columna en tablas existentes y ninguna función existente se reemplaza.
--
-- Nombres: el tipo de habitación es `categoria_de_recurso` y la habitación es `recurso` (con `modelo` NOCHE), porque el mismo módulo alquilará otras cosas por noche o por tramo más adelante.
--
-- Reglas de esta migración (las mismas de 0001 a 0166):
--  * Su reversión es un script aparte, revisado y DESTRUCTIVO si hay datos: `migraciones/reversiones/0168_revertir_tipos_de_habitacion_y_habitaciones.sql`. El ejecutor no la aplica y frena si
--    alguna tabla tiene filas.
--  * Ninguna función SECURITY DEFINER. Toda función fija `search_path = pg_catalog, public, pg_temp` y califica sus tablas con `public.`.
--  * Nadie recibe DELETE ni TRUNCATE; los disparadores los frenan aun al dueño de la base. Un tipo se desactiva y una habitación se da de baja con fecha: no se borran. INSERT y UPDATE por columna.
--    RLS activa y FORZADA; una política por comando, ninguna `FOR ALL`. Solo la aplicación recibe privilegios (plataforma, grupo, trabajos, público: nada).
--  * Toda única de una tabla con `empresa_id` lo incluye y toda clave foránea entre tablas de empresa es COMPUESTA: un tipo de otra sucursal o de otra empresa no se puede asignar.
--  * La persona que da de alta, carga o asigna es la del contexto firmado (`app_persona_id()`), nunca la que mande el navegador. La auditoría la escribe el caso de uso en la misma transacción.
--  * Los nombres se validan con la LISTA DE PERMITIDOS de 0025 (`texto_de_catalogo_valido`), no con una lista de prohibidos.
--  * DEPENDE de 0001, 0005, 0007, 0025 y 0165 (el encuadre del renglón de venta: el encuadre del tipo es el que la reserva copia al renglón); se comprueba al empezar.
--
-- Decisiones de diseño (probadas por `test/integracion/reservas-habitaciones-migracion.test.ts`):
--  H1. `categoria_nombre_uk` y `recurso_nombre_uk`: el nombre es único por sucursal SIN distinguir mayúsculas («Doble» y «doble», «CABAÑA» y «cabaña» chocan). Dos altas a la vez con el mismo
--      nombre: pasa una. Usa el orden ICU de 0005 (`sucursal_nombre_ci`, no determinista de nivel 2: ignora mayúsculas, distingue acentos) y no `lower(nombre)`, que con locale `C` no
--      pasa a minúscula la Ñ ni las vocales con acento (0005 A6).
--  H2. `categoria_encuadre_ck`: el encuadre del tipo es una lista CERRADA (HOSPEDAJE, LOCACION), obligatoria y sin valor por defecto (nadie la elige por omisión). Es la misma lista del dominio de
--      reservas; una prueba de espejo compara las dos, y cada valor cumple la FORMA de 0165 (`^[A-Z_]{1,20}$`).
--  H3. `capacidad_de_categoria` es de SOLO INSERCIÓN con `vigente_desde` (T11): cambiar la capacidad agrega una fila que rige desde una fecha; la anterior queda como rastro. Única por (tipo, fecha).
--  H4. Las cotas de la capacidad (T12, T13 y T14): adultos 1 a 99, menores 0 a 99, plazas 1 a 99, plazas en cama compartida 0 a plazas, camas extra 0 a 9, cunas 0 a 9 (una cuna no es una
--      plaza). Adultos y menores no superan las plazas más las camas extra.
--  H5. `categoria_con_capacidad` y `recurso_con_tipo` (diferidos al COMMIT): un tipo no existe sin su capacidad y una habitación no existe sin su tipo vigente desde el día de su alta.
--  H6. `categoria_del_recurso` es de SOLO INSERCIÓN con `vigente_desde` (T13): mover una habitación de tipo agrega una fila que rige desde una fecha; las reservas hechas conservan su tipo
--      (lo copian al reservar). El tipo y la habitación son de la MISMA sucursal (clave foránea compuesta con la sucursal) y el tipo tiene que estar activo.
--  H7. De la habitación no cambian nunca la sucursal, el modelo ni el día de alta; de los dos, ni la empresa ni la sucursal. La baja es una fecha (`inactivo_desde`) y se puede quitar (reactivar).
--  H8. Horas de entrada y salida en minutos enteros (14:00 y 10:00 por defecto); las fechas, civiles de Argentina, entre 2000 y 2200 (un error de carga no crea un año 0001 ni 9999).

DO $$
BEGIN
  IF to_regclass('public.empresa') IS NULL OR to_regclass('public.sucursal') IS NULL OR to_regclass('public.persona') IS NULL
     OR to_regprocedure('public.fijar_version_y_fecha()') IS NULL OR to_regprocedure('public.solo_insercion()') IS NULL
     OR to_regprocedure('public.sin_borrado()') IS NULL OR to_regprocedure('public.empresa_operable(uuid)') IS NULL
     OR to_regprocedure('public.app_persona_id()') IS NULL OR to_regprocedure('public.app_empresa_id()') IS NULL
     OR to_regprocedure('public.texto_de_catalogo_valido(text, integer)') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_collation WHERE collname = 'sucursal_nombre_ci' AND collnamespace = 'public'::regnamespace) THEN
    RAISE EXCEPTION 'los tipos de habitación requieren 0001, 0005, 0007 y 0025 aplicadas antes (sucursal, orden de nombres, funciones de contexto, de borrado y de texto)'
      USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'linea_cuenta' AND column_name = 'encuadre') THEN
    RAISE EXCEPTION 'los tipos de habitación requieren 0165 aplicada antes (el encuadre del renglón de venta)'
      USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.categoria_de_recurso') IS NOT NULL OR to_regclass('public.capacidad_de_categoria') IS NOT NULL
     OR to_regclass('public.recurso') IS NOT NULL OR to_regclass('public.categoria_del_recurso') IS NOT NULL THEN
    RAISE EXCEPTION 'los tipos de habitación nacen en 0168: alguna de sus tablas ya existe (alguien la creó a mano); hay que revisarla antes de migrar'
      USING ERRCODE = '55000';
  END IF;
END
$$;

-- ---------------------------------------------------------------------------------------------
-- El tipo de habitación
-- ---------------------------------------------------------------------------------------------
CREATE TABLE categoria_de_recurso (
  id             uuid NOT NULL DEFAULT gen_random_uuid(),   -- lo manda la app: es la idempotencia del alta
  empresa_id     uuid NOT NULL,
  sucursal_id    uuid NOT NULL,
  nombre         text NOT NULL,
  encuadre       text NOT NULL,                 -- H2: sin DEFAULT a propósito
  activa         boolean NOT NULL DEFAULT true,
  creada_en      timestamptz NOT NULL,          -- el `ahora` de la aplicación, no now()
  creada_por     uuid NOT NULL,
  creado_en      timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  version        integer NOT NULL DEFAULT 1,
  CONSTRAINT categoria_de_recurso_pkey PRIMARY KEY (id),
  CONSTRAINT categoria_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT categoria_id_empresa_sucursal_uk UNIQUE (id, empresa_id, sucursal_id),
  CONSTRAINT categoria_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT categoria_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES sucursal (id, empresa_id),
  CONSTRAINT categoria_creada_por_fkey FOREIGN KEY (creada_por) REFERENCES persona (id),
  CONSTRAINT categoria_nombre_ck CHECK (texto_de_catalogo_valido(nombre, 80)),
  CONSTRAINT categoria_encuadre_ck CHECK (encuadre IN ('HOSPEDAJE', 'LOCACION'))
);
-- H1: único por sucursal sin distinguir mayúsculas.
CREATE UNIQUE INDEX categoria_nombre_uk ON categoria_de_recurso (empresa_id, sucursal_id, nombre COLLATE sucursal_nombre_ci);

-- ---------------------------------------------------------------------------------------------
-- La capacidad del tipo, con vigencia (H3 y H4)
-- ---------------------------------------------------------------------------------------------
CREATE TABLE capacidad_de_categoria (
  id                        uuid NOT NULL DEFAULT gen_random_uuid(),   -- lo manda la app: es la idempotencia de la carga
  empresa_id                uuid NOT NULL,
  categoria_id              uuid NOT NULL,
  vigente_desde             date NOT NULL,
  maximo_adultos            integer NOT NULL,
  maximo_menores            integer NOT NULL,
  plazas                    integer NOT NULL,
  plazas_en_cama_compartida integer NOT NULL,
  maximo_camas_extra        integer NOT NULL,
  maximo_cunas              integer NOT NULL,
  cargada_en                timestamptz NOT NULL,
  cargada_por               uuid NOT NULL,
  creado_en                 timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT capacidad_de_categoria_pkey PRIMARY KEY (id),
  CONSTRAINT capacidad_vigencia_uk UNIQUE (empresa_id, categoria_id, vigente_desde),
  CONSTRAINT capacidad_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT capacidad_categoria_fkey FOREIGN KEY (categoria_id, empresa_id) REFERENCES categoria_de_recurso (id, empresa_id),
  CONSTRAINT capacidad_cargada_por_fkey FOREIGN KEY (cargada_por) REFERENCES persona (id),
  CONSTRAINT capacidad_fecha_ck CHECK (vigente_desde BETWEEN date '2000-01-01' AND date '2200-12-31'),
  CONSTRAINT capacidad_cotas_ck CHECK (
    maximo_adultos BETWEEN 1 AND 99 AND maximo_menores BETWEEN 0 AND 99 AND plazas BETWEEN 1 AND 99
    AND plazas_en_cama_compartida BETWEEN 0 AND plazas AND maximo_camas_extra BETWEEN 0 AND 9 AND maximo_cunas BETWEEN 0 AND 9
  ),
  CONSTRAINT capacidad_personas_ck CHECK (maximo_adultos <= plazas + maximo_camas_extra AND maximo_menores <= plazas + maximo_camas_extra)
);

-- ---------------------------------------------------------------------------------------------
-- La habitación
-- ---------------------------------------------------------------------------------------------
CREATE TABLE recurso (
  id             uuid NOT NULL DEFAULT gen_random_uuid(),   -- lo manda la app: es la idempotencia del alta
  empresa_id     uuid NOT NULL,
  sucursal_id    uuid NOT NULL,
  modelo         text NOT NULL DEFAULT 'NOCHE',
  nombre         text NOT NULL,
  hora_entrada   time NOT NULL DEFAULT time '14:00',
  hora_salida    time NOT NULL DEFAULT time '10:00',
  activo_desde   date NOT NULL,
  inactivo_desde date,
  creado_por     uuid NOT NULL,
  dado_de_alta_en timestamptz NOT NULL,         -- el `ahora` de la aplicación, no now()
  creado_en      timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  version        integer NOT NULL DEFAULT 1,
  CONSTRAINT recurso_pkey PRIMARY KEY (id),
  CONSTRAINT recurso_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT recurso_id_empresa_sucursal_uk UNIQUE (id, empresa_id, sucursal_id),
  CONSTRAINT recurso_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT recurso_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES sucursal (id, empresa_id),
  CONSTRAINT recurso_creado_por_fkey FOREIGN KEY (creado_por) REFERENCES persona (id),
  CONSTRAINT recurso_modelo_ck CHECK (modelo IN ('NOCHE')),
  CONSTRAINT recurso_nombre_ck CHECK (texto_de_catalogo_valido(nombre, 80)),
  CONSTRAINT recurso_horas_ck CHECK (EXTRACT(SECOND FROM hora_entrada) = 0 AND EXTRACT(SECOND FROM hora_salida) = 0),
  CONSTRAINT recurso_fechas_ck CHECK (
    activo_desde BETWEEN date '2000-01-01' AND date '2200-12-31'
    AND (inactivo_desde IS NULL OR (inactivo_desde > activo_desde AND inactivo_desde <= date '2200-12-31'))
  )
);
CREATE UNIQUE INDEX recurso_nombre_uk ON recurso (empresa_id, sucursal_id, nombre COLLATE sucursal_nombre_ci);

-- ---------------------------------------------------------------------------------------------
-- El tipo de cada habitación, con vigencia (H6)
-- ---------------------------------------------------------------------------------------------
CREATE TABLE categoria_del_recurso (
  id            uuid NOT NULL DEFAULT gen_random_uuid(),   -- lo manda la app: es la idempotencia de la asignación
  empresa_id    uuid NOT NULL,
  sucursal_id   uuid NOT NULL,
  recurso_id    uuid NOT NULL,
  categoria_id  uuid NOT NULL,
  vigente_desde date NOT NULL,
  asignada_en   timestamptz NOT NULL,
  asignada_por  uuid NOT NULL,
  creado_en     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT categoria_del_recurso_pkey PRIMARY KEY (id),
  CONSTRAINT categoria_del_recurso_vigencia_uk UNIQUE (empresa_id, recurso_id, vigente_desde),
  CONSTRAINT categoria_del_recurso_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT categoria_del_recurso_recurso_fkey FOREIGN KEY (recurso_id, empresa_id, sucursal_id) REFERENCES recurso (id, empresa_id, sucursal_id),
  CONSTRAINT categoria_del_recurso_categoria_fkey FOREIGN KEY (categoria_id, empresa_id, sucursal_id) REFERENCES categoria_de_recurso (id, empresa_id, sucursal_id),
  CONSTRAINT categoria_del_recurso_asignada_por_fkey FOREIGN KEY (asignada_por) REFERENCES persona (id),
  CONSTRAINT categoria_del_recurso_fecha_ck CHECK (vigente_desde BETWEEN date '2000-01-01' AND date '2200-12-31')
);
-- Las habitaciones de un tipo (para la ocupación y el cupo por tipo de los tramos de reservas).
CREATE INDEX categoria_del_recurso_por_tipo_idx ON categoria_del_recurso (empresa_id, categoria_id, vigente_desde);

-- ---------------------------------------------------------------------------------------------
-- Disparadores
-- ---------------------------------------------------------------------------------------------
-- Altas: la persona es la del contexto (las cuatro tablas usan la misma regla con su columna).
CREATE FUNCTION categoria_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.creada_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el tipo lo da de alta la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'categoria_persona_del_contexto';
  END IF;
  IF NOT NEW.activa THEN
    RAISE EXCEPTION 'un tipo nace activo'
      USING ERRCODE = '23514', CONSTRAINT = 'categoria_nace_activa';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION capacidad_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.cargada_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la capacidad la carga la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'capacidad_persona_del_contexto';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION recurso_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.creado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la habitación la da de alta la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'recurso_persona_del_contexto';
  END IF;
  IF NEW.inactivo_desde IS NOT NULL THEN
    RAISE EXCEPTION 'una habitación nace sin baja'
      USING ERRCODE = '23514', CONSTRAINT = 'recurso_nace_activo';
  END IF;
  RETURN NEW;
END
$$;

-- H6: la asignación la hace la persona del contexto, a un tipo ACTIVO. El tipo se lee con FOR SHARE: quien lo desactiva a la vez espera o falla.
CREATE FUNCTION categoria_del_recurso_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.asignada_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el tipo de la habitación lo asigna la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'categoria_del_recurso_persona_del_contexto';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.categoria_de_recurso c
     WHERE c.id = NEW.categoria_id AND c.empresa_id = NEW.empresa_id AND c.activa
       FOR SHARE
  ) THEN
    RAISE EXCEPTION 'no se asigna una habitación a un tipo inactivo'
      USING ERRCODE = '23514', CONSTRAINT = 'categoria_del_recurso_tipo_activo';
  END IF;
  RETURN NEW;
END
$$;

-- Cambios del tipo: solo nombre, encuadre y activa (la columna de privilegios ya lo limita; esto frena también al dueño de la base).
CREATE FUNCTION categoria_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.creada_en IS DISTINCT FROM OLD.creada_en OR NEW.creada_por IS DISTINCT FROM OLD.creada_por OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'la identidad de un tipo de habitación no se puede cambiar'
      USING ERRCODE = '23514', CONSTRAINT = 'categoria_inmutable';
  END IF;
  RETURN NEW;
END
$$;

-- H7: de la habitación no cambian la identidad, la sucursal, el modelo ni el día de alta.
CREATE FUNCTION recurso_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.modelo IS DISTINCT FROM OLD.modelo OR NEW.activo_desde IS DISTINCT FROM OLD.activo_desde
     OR NEW.creado_por IS DISTINCT FROM OLD.creado_por OR NEW.dado_de_alta_en IS DISTINCT FROM OLD.dado_de_alta_en
     OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'la identidad de una habitación no se puede cambiar'
      USING ERRCODE = '23514', CONSTRAINT = 'recurso_inmutable';
  END IF;
  RETURN NEW;
END
$$;

-- H5 (diferidos al COMMIT): un tipo sin capacidad y una habitación sin tipo vigente desde su alta no se confirman.
CREATE FUNCTION categoria_verificar_capacidad() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.capacidad_de_categoria k WHERE k.categoria_id = NEW.id AND k.empresa_id = NEW.empresa_id) THEN
    RAISE EXCEPTION 'un tipo de habitación no existe sin su capacidad'
      USING ERRCODE = '23514', CONSTRAINT = 'categoria_con_capacidad';
  END IF;
  RETURN NULL;
END
$$;

CREATE FUNCTION recurso_verificar_tipo() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.categoria_del_recurso a
     WHERE a.recurso_id = NEW.id AND a.empresa_id = NEW.empresa_id AND a.vigente_desde <= NEW.activo_desde
  ) THEN
    RAISE EXCEPTION 'una habitación no existe sin su tipo vigente desde el día de alta'
      USING ERRCODE = '23514', CONSTRAINT = 'recurso_con_tipo';
  END IF;
  RETURN NULL;
END
$$;

-- El orden de los BEFORE de un mismo evento es el alfabético: la validación antes de la versión.
CREATE TRIGGER categoria_alta BEFORE INSERT ON categoria_de_recurso FOR EACH ROW EXECUTE FUNCTION categoria_validar_alta();
CREATE TRIGGER categoria_cambio BEFORE UPDATE ON categoria_de_recurso FOR EACH ROW EXECUTE FUNCTION categoria_validar_cambio();
CREATE TRIGGER categoria_version BEFORE UPDATE ON categoria_de_recurso FOR EACH ROW EXECUTE FUNCTION fijar_version_y_fecha();
CREATE TRIGGER categoria_sin_borrado BEFORE DELETE ON categoria_de_recurso FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER categoria_sin_truncate BEFORE TRUNCATE ON categoria_de_recurso FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE CONSTRAINT TRIGGER categoria_con_capacidad AFTER INSERT ON categoria_de_recurso
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION categoria_verificar_capacidad();

CREATE TRIGGER capacidad_alta BEFORE INSERT ON capacidad_de_categoria FOR EACH ROW EXECUTE FUNCTION capacidad_validar_alta();
CREATE TRIGGER capacidad_solo_insercion BEFORE UPDATE OR DELETE ON capacidad_de_categoria FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER capacidad_sin_truncate BEFORE TRUNCATE ON capacidad_de_categoria FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

CREATE TRIGGER recurso_alta BEFORE INSERT ON recurso FOR EACH ROW EXECUTE FUNCTION recurso_validar_alta();
CREATE TRIGGER recurso_cambio BEFORE UPDATE ON recurso FOR EACH ROW EXECUTE FUNCTION recurso_validar_cambio();
CREATE TRIGGER recurso_version BEFORE UPDATE ON recurso FOR EACH ROW EXECUTE FUNCTION fijar_version_y_fecha();
CREATE TRIGGER recurso_sin_borrado BEFORE DELETE ON recurso FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER recurso_sin_truncate BEFORE TRUNCATE ON recurso FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE CONSTRAINT TRIGGER recurso_con_tipo AFTER INSERT ON recurso
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION recurso_verificar_tipo();

CREATE TRIGGER categoria_del_recurso_alta BEFORE INSERT ON categoria_del_recurso FOR EACH ROW EXECUTE FUNCTION categoria_del_recurso_validar_alta();
CREATE TRIGGER categoria_del_recurso_solo_insercion BEFORE UPDATE OR DELETE ON categoria_del_recurso FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER categoria_del_recurso_sin_truncate BEFORE TRUNCATE ON categoria_del_recurso FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

-- ---------------------------------------------------------------------------------------------
-- Privilegios: por columna, y nadie recibe DELETE. Solo la aplicación.
-- ---------------------------------------------------------------------------------------------
REVOKE ALL ON categoria_de_recurso, capacidad_de_categoria, recurso, categoria_del_recurso FROM PUBLIC;
GRANT SELECT ON categoria_de_recurso, capacidad_de_categoria, recurso, categoria_del_recurso TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, nombre, encuadre, creada_en, creada_por) ON categoria_de_recurso TO pedernal_app;
GRANT UPDATE (nombre, encuadre, activa) ON categoria_de_recurso TO pedernal_app;
GRANT INSERT (id, empresa_id, categoria_id, vigente_desde, maximo_adultos, maximo_menores, plazas, plazas_en_cama_compartida, maximo_camas_extra, maximo_cunas,
              cargada_en, cargada_por) ON capacidad_de_categoria TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, nombre, hora_entrada, hora_salida, activo_desde, creado_por, dado_de_alta_en) ON recurso TO pedernal_app;
GRANT UPDATE (nombre, hora_entrada, hora_salida, inactivo_desde) ON recurso TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, recurso_id, categoria_id, vigente_desde, asignada_en, asignada_por) ON categoria_del_recurso TO pedernal_app;

-- ---------------------------------------------------------------------------------------------
-- RLS: activa y forzada; una política por comando
-- ---------------------------------------------------------------------------------------------
ALTER TABLE categoria_de_recurso ENABLE ROW LEVEL SECURITY;
ALTER TABLE categoria_de_recurso FORCE ROW LEVEL SECURITY;
ALTER TABLE capacidad_de_categoria ENABLE ROW LEVEL SECURITY;
ALTER TABLE capacidad_de_categoria FORCE ROW LEVEL SECURITY;
ALTER TABLE recurso ENABLE ROW LEVEL SECURITY;
ALTER TABLE recurso FORCE ROW LEVEL SECURITY;
ALTER TABLE categoria_del_recurso ENABLE ROW LEVEL SECURITY;
ALTER TABLE categoria_del_recurso FORCE ROW LEVEL SECURITY;

CREATE POLICY categoria_app_leer ON categoria_de_recurso FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY categoria_app_alta ON categoria_de_recurso FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
-- `FOR SHARE` (quien asigna una habitación) y el cambio pasan por esta política.
CREATE POLICY categoria_app_cambiar ON categoria_de_recurso FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));

CREATE POLICY capacidad_app_leer ON capacidad_de_categoria FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY capacidad_app_alta ON capacidad_de_categoria FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));

CREATE POLICY recurso_app_leer ON recurso FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY recurso_app_alta ON recurso FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY recurso_app_cambiar ON recurso FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));

CREATE POLICY categoria_del_recurso_app_leer ON categoria_del_recurso FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY categoria_del_recurso_app_alta ON categoria_del_recurso FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
