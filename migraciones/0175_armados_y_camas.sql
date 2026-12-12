-- 0175_armados_y_camas: los ARMADOS (cómo se vende una habitación: Single, Doble, y mañana Triple; con N plazas) y las CAMAS (la cama que se elige dentro de un armado: individual, doble twin,
-- doble matrimonial) como catálogos por empresa; qué camas ofrece cada armado; qué armados admite cada habitación; y el armado y la cama que lleva una estadía (Reservas; brief PR-RES motor de
-- armado de camas, Fase 1, reglas R-1 a R-6; maqueta aprobada por el dueño el 12/12/2026: el PRODUCTO es tipo × armado y define las plazas; la CAMA se elige entre las que ese armado ofrece y NO
-- cambia el armado ni el precio).
-- Es ADITIVA sobre 0173: cuatro tablas nuevas y dos columnas NULAS en `estadia` (`armado_id`, `cama_id`); ninguna fila existente cambia ni se vuelve inválida (una estadía sin armado sigue siendo válida).
--
-- Reglas de esta migración (las mismas de 0001 a 0173):
--  * Su reversión es un script aparte, revisado y DESTRUCTIVO si hay datos: `migraciones/reversiones/0175_revertir_armados_y_camas.sql`. El ejecutor no la aplica y frena si alguna de las cuatro
--    tablas tiene filas o si alguna estadía lleva armado o cama. Devuelve `estadia` y sus funciones a como las dejó 0173.
--  * Ninguna función SECURITY DEFINER. Toda función fija `search_path = pg_catalog, public, pg_temp` y califica sus tablas con `public.`.
--  * Nadie recibe DELETE ni TRUNCATE; los disparadores los frenan aun al dueño de la base. Un armado o una cama NO se borra ni pierde su identidad (R-1): se desactiva. INSERT y UPDATE por columna.
--    RLS activa y FORZADA; una política por comando, ninguna `FOR ALL`. Solo la aplicación recibe privilegios.
--  * Toda única de una tabla con `empresa_id` lo incluye y toda clave foránea entre tablas de empresa es COMPUESTA: un armado, una cama o una habitación de otra empresa no se pueden combinar.
--  * La persona que da de alta es la del contexto firmado (`app_persona_id()`), nunca la que mande el navegador. La auditoría la escribe el caso de uso en la misma transacción.
--  * Los textos se validan con la LISTA DE PERMITIDOS de 0025 (`texto_de_catalogo_valido`).
--  * DEPENDE de 0001, 0025, 0168 (habitación, tipo y capacidad) y 0173 (`estadia`); se comprueba al empezar.
--
-- Decisiones de diseño (probadas por `test/integracion/reservas-armados-migracion.test.ts`):
--  A1 (R-1). Armado y cama tienen id estable y nombre único por empresa sin distinguir mayúsculas; se desactivan, no se borran. Toda referencia es por id con clave foránea compuesta con la empresa.
--  A2 (R-3). Las PLAZAS son del armado (1 a 99) y NO cambian nunca: cambiar las plazas es crear otro armado (así lo ya admitido y lo ya reservado no queda por encima de ningún tope). La cama no
--      tiene plazas ni precio.
--  A3. `armado_cama` dice qué camas ofrece cada armado, con id propio y estable (de él cuelgan, después, las instrucciones de armado y el consumo de blanco). Una cama que ya no se ofrece se
--      marca `activa = false`: no se borra, así las estadías que la tienen siguen siendo válidas.
--  A4 (R-4). `habitacion_armado` dice qué armados admite cada habitación. Un armado solo se admite si sus plazas no superan las plazas del tipo (con su capacidad más reciente) de la habitación.
--      Una habitación sin ningún armado admitido no tiene qué vender con armado (nace cerrado: las habitaciones existentes no admiten ninguno hasta que alguien lo declare).
--  A5 (R-2). La estadía guarda `armado_id` y `cama_id` (NULOS: sin especificar). La cama tiene que estar ofrecida por ese armado: clave foránea compuesta (empresa, armado, cama) a `armado_cama`
--      (con cama nula no se comprueba) y un CHECK impide cama sin armado. Ni el nombre comercial ni el nombre de la cama se guardan: se derivan al leer.
--  A6 (R-5). DIFERIDO AL COMMIT: toda ocupación vigente de una estadía con armado es de una habitación que admite ese armado, y cambiar el armado de la estadía revisa sus ocupaciones vigentes.
--      Lo ya reservado no se invalida si después se deja de admitir (no hay disparador sobre `habitacion_armado` que mire reservas).
--  A7. En una transición de estado (entrada, salida, cancelar, no se presentó) no cambian el armado ni la cama; en una estadía cerrada tampoco.

DO $$
BEGIN
  IF to_regclass('public.empresa') IS NULL OR to_regclass('public.persona') IS NULL OR to_regclass('public.recurso') IS NULL
     OR to_regclass('public.categoria_del_recurso') IS NULL OR to_regclass('public.capacidad_de_categoria') IS NULL OR to_regclass('public.estadia') IS NULL
     OR to_regclass('public.ocupacion_de_agenda') IS NULL
     OR to_regprocedure('public.fijar_version_y_fecha()') IS NULL OR to_regprocedure('public.sin_borrado()') IS NULL
     OR to_regprocedure('public.empresa_operable(uuid)') IS NULL OR to_regprocedure('public.app_persona_id()') IS NULL
     OR to_regprocedure('public.app_empresa_id()') IS NULL OR to_regprocedure('public.texto_de_catalogo_valido(text, integer)') IS NULL THEN
    RAISE EXCEPTION 'los armados y las camas requieren 0001, 0025, 0168 y 0173 aplicadas antes (habitación, tipo, capacidad, estadía y funciones de contexto, de borrado y de texto)'
      USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.armado') IS NOT NULL OR to_regclass('public.cama') IS NOT NULL
     OR to_regclass('public.armado_cama') IS NOT NULL OR to_regclass('public.habitacion_armado') IS NOT NULL THEN
    RAISE EXCEPTION 'los armados y las camas nacen en 0175: alguna de sus tablas ya existe (alguien la creó a mano); hay que revisarla antes de migrar'
      USING ERRCODE = '55000';
  END IF;
END
$$;

-- ---------------------------------------------------------------------------------------------
-- Los catálogos: armado y cama
-- ---------------------------------------------------------------------------------------------
CREATE TABLE armado (
  id              uuid NOT NULL DEFAULT gen_random_uuid(),   -- lo manda la app: es la idempotencia del alta
  empresa_id      uuid NOT NULL,
  nombre          text NOT NULL,
  plazas          smallint NOT NULL,
  orden           smallint NOT NULL DEFAULT 0,
  activo          boolean NOT NULL DEFAULT true,
  creado_por      uuid NOT NULL,
  dado_de_alta_en timestamptz NOT NULL,                       -- el `ahora` de la aplicación, no now()
  creado_en       timestamptz NOT NULL DEFAULT now(),
  actualizado_en  timestamptz NOT NULL DEFAULT now(),
  version         integer NOT NULL DEFAULT 1,
  CONSTRAINT armado_pkey PRIMARY KEY (id),
  CONSTRAINT armado_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT armado_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT armado_creado_por_fkey FOREIGN KEY (creado_por) REFERENCES persona (id),
  CONSTRAINT armado_nombre_ck CHECK (texto_de_catalogo_valido(nombre, 60)),
  CONSTRAINT armado_plazas_ck CHECK (plazas BETWEEN 1 AND 99),
  CONSTRAINT armado_orden_ck CHECK (orden BETWEEN 0 AND 999)
);
CREATE UNIQUE INDEX armado_nombre_uk ON armado (empresa_id, lower(nombre));

CREATE TABLE cama (
  id              uuid NOT NULL DEFAULT gen_random_uuid(),
  empresa_id      uuid NOT NULL,
  nombre          text NOT NULL,
  descripcion     text NOT NULL,
  orden           smallint NOT NULL DEFAULT 0,
  activa          boolean NOT NULL DEFAULT true,
  creada_por      uuid NOT NULL,
  dada_de_alta_en timestamptz NOT NULL,
  creado_en       timestamptz NOT NULL DEFAULT now(),
  actualizado_en  timestamptz NOT NULL DEFAULT now(),
  version         integer NOT NULL DEFAULT 1,
  CONSTRAINT cama_pkey PRIMARY KEY (id),
  CONSTRAINT cama_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT cama_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT cama_creada_por_fkey FOREIGN KEY (creada_por) REFERENCES persona (id),
  CONSTRAINT cama_nombre_ck CHECK (texto_de_catalogo_valido(nombre, 60)),
  CONSTRAINT cama_descripcion_ck CHECK (texto_de_catalogo_valido(descripcion, 80)),
  CONSTRAINT cama_orden_ck CHECK (orden BETWEEN 0 AND 999)
);
CREATE UNIQUE INDEX cama_nombre_uk ON cama (empresa_id, lower(nombre));

-- Qué camas ofrece cada armado (A3): id propio y estable; una cama que deja de ofrecerse se desactiva.
CREATE TABLE armado_cama (
  id              uuid NOT NULL DEFAULT gen_random_uuid(),
  empresa_id      uuid NOT NULL,
  armado_id       uuid NOT NULL,
  cama_id         uuid NOT NULL,
  orden           smallint NOT NULL DEFAULT 0,
  activa          boolean NOT NULL DEFAULT true,
  creada_por      uuid NOT NULL,
  dada_de_alta_en timestamptz NOT NULL,
  creado_en       timestamptz NOT NULL DEFAULT now(),
  actualizado_en  timestamptz NOT NULL DEFAULT now(),
  version         integer NOT NULL DEFAULT 1,
  CONSTRAINT armado_cama_pkey PRIMARY KEY (id),
  CONSTRAINT armado_cama_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT armado_cama_par_uk UNIQUE (empresa_id, armado_id, cama_id),
  CONSTRAINT armado_cama_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT armado_cama_armado_fkey FOREIGN KEY (armado_id, empresa_id) REFERENCES armado (id, empresa_id),
  CONSTRAINT armado_cama_cama_fkey FOREIGN KEY (cama_id, empresa_id) REFERENCES cama (id, empresa_id),
  CONSTRAINT armado_cama_creada_por_fkey FOREIGN KEY (creada_por) REFERENCES persona (id),
  CONSTRAINT armado_cama_orden_ck CHECK (orden BETWEEN 0 AND 999)
);

-- Qué armados admite cada habitación (A4): una fila por habitación y armado; dejar de admitirlo se marca `activa = false`.
CREATE TABLE habitacion_armado (
  id              uuid NOT NULL DEFAULT gen_random_uuid(),
  empresa_id      uuid NOT NULL,
  sucursal_id     uuid NOT NULL,
  recurso_id      uuid NOT NULL,
  armado_id       uuid NOT NULL,
  activa          boolean NOT NULL DEFAULT true,
  creada_por      uuid NOT NULL,
  dada_de_alta_en timestamptz NOT NULL,
  creado_en       timestamptz NOT NULL DEFAULT now(),
  actualizado_en  timestamptz NOT NULL DEFAULT now(),
  version         integer NOT NULL DEFAULT 1,
  CONSTRAINT habitacion_armado_pkey PRIMARY KEY (id),
  CONSTRAINT habitacion_armado_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT habitacion_armado_par_uk UNIQUE (empresa_id, recurso_id, armado_id),
  CONSTRAINT habitacion_armado_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT habitacion_armado_recurso_fkey FOREIGN KEY (recurso_id, empresa_id, sucursal_id) REFERENCES recurso (id, empresa_id, sucursal_id),
  CONSTRAINT habitacion_armado_armado_fkey FOREIGN KEY (armado_id, empresa_id) REFERENCES armado (id, empresa_id),
  CONSTRAINT habitacion_armado_creada_por_fkey FOREIGN KEY (creada_por) REFERENCES persona (id)
);

-- ---------------------------------------------------------------------------------------------
-- La estadía lleva su armado y su cama (A5): nulos = sin especificar; nada existente cambia
-- ---------------------------------------------------------------------------------------------
ALTER TABLE estadia ADD COLUMN armado_id uuid;
ALTER TABLE estadia ADD COLUMN cama_id uuid;
ALTER TABLE estadia
  ADD CONSTRAINT estadia_armado_fkey FOREIGN KEY (armado_id, empresa_id) REFERENCES armado (id, empresa_id);
-- MATCH SIMPLE: con `cama_id` nulo no se comprueba (sin especificar); con cama, la cama tiene que estar ofrecida por el armado.
ALTER TABLE estadia
  ADD CONSTRAINT estadia_cama_ofrecida_fkey FOREIGN KEY (empresa_id, armado_id, cama_id) REFERENCES armado_cama (empresa_id, armado_id, cama_id);
ALTER TABLE estadia
  ADD CONSTRAINT estadia_cama_con_armado_ck CHECK (cama_id IS NULL OR armado_id IS NOT NULL);

-- ---------------------------------------------------------------------------------------------
-- Disparadores
-- ---------------------------------------------------------------------------------------------
-- Alta de un catálogo: la persona que da de alta es la del contexto.
CREATE FUNCTION armado_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.creado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el armado lo carga la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'armado_persona_del_contexto';
  END IF;
  IF NOT NEW.activo THEN
    RAISE EXCEPTION 'un armado nace activo'
      USING ERRCODE = '23514', CONSTRAINT = 'armado_nace_activo';
  END IF;
  RETURN NEW;
END
$$;

-- A2: del armado cambian el nombre, el orden y si está activo; sus plazas NO cambian nunca.
CREATE FUNCTION armado_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.plazas IS DISTINCT FROM OLD.plazas
     OR NEW.creado_por IS DISTINCT FROM OLD.creado_por OR NEW.dado_de_alta_en IS DISTINCT FROM OLD.dado_de_alta_en OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'las plazas y la identidad de un armado no cambian: se crea otro'
      USING ERRCODE = '23514', CONSTRAINT = 'armado_inmutable';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION cama_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.creada_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la cama la carga la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'cama_persona_del_contexto';
  END IF;
  IF NOT NEW.activa THEN
    RAISE EXCEPTION 'una cama nace activa'
      USING ERRCODE = '23514', CONSTRAINT = 'cama_nace_activa';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION cama_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id
     OR NEW.creada_por IS DISTINCT FROM OLD.creada_por OR NEW.dada_de_alta_en IS DISTINCT FROM OLD.dada_de_alta_en OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'la identidad de una cama no cambia'
      USING ERRCODE = '23514', CONSTRAINT = 'cama_inmutable';
  END IF;
  RETURN NEW;
END
$$;

-- Lo activo se exige al nacer o al reactivar, no solo en el caso de uso (un armado o una cama que no existen los frena la clave foránea).
CREATE FUNCTION armado_cama_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.creada_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la cama del armado la carga la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'armado_cama_persona_del_contexto';
  END IF;
  IF NOT NEW.activa THEN
    RAISE EXCEPTION 'una cama de un armado nace activa'
      USING ERRCODE = '23514', CONSTRAINT = 'armado_cama_nace_activa';
  END IF;
  IF EXISTS (SELECT 1 FROM public.armado a WHERE a.id = NEW.armado_id AND a.empresa_id = NEW.empresa_id AND NOT a.activo) THEN
    RAISE EXCEPTION 'el armado de una cama ofrecida está activo'
      USING ERRCODE = '23514', CONSTRAINT = 'armado_cama_armado_activo';
  END IF;
  IF EXISTS (SELECT 1 FROM public.cama c WHERE c.id = NEW.cama_id AND c.empresa_id = NEW.empresa_id AND NOT c.activa) THEN
    RAISE EXCEPTION 'una cama ofrecida está activa'
      USING ERRCODE = '23514', CONSTRAINT = 'armado_cama_cama_activa';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION armado_cama_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.armado_id IS DISTINCT FROM OLD.armado_id
     OR NEW.cama_id IS DISTINCT FROM OLD.cama_id OR NEW.creada_por IS DISTINCT FROM OLD.creada_por
     OR NEW.dada_de_alta_en IS DISTINCT FROM OLD.dada_de_alta_en OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'de la cama de un armado cambian solo el orden y si está activa'
      USING ERRCODE = '23514', CONSTRAINT = 'armado_cama_inmutable';
  END IF;
  IF NEW.activa AND NOT OLD.activa THEN
    IF EXISTS (SELECT 1 FROM public.armado a WHERE a.id = NEW.armado_id AND a.empresa_id = NEW.empresa_id AND NOT a.activo) THEN
      RAISE EXCEPTION 'el armado de una cama ofrecida está activo'
        USING ERRCODE = '23514', CONSTRAINT = 'armado_cama_armado_activo';
    END IF;
    IF EXISTS (SELECT 1 FROM public.cama c WHERE c.id = NEW.cama_id AND c.empresa_id = NEW.empresa_id AND NOT c.activa) THEN
      RAISE EXCEPTION 'una cama ofrecida está activa'
        USING ERRCODE = '23514', CONSTRAINT = 'armado_cama_cama_activa';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

-- A4 (R-4): las plazas del armado no superan las plazas del tipo de la habitación (el tipo y la capacidad más recientes; la base no lee el reloj).
CREATE FUNCTION habitacion_armado_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_plazas_del_armado smallint;
  v_plazas_del_tipo smallint;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.creada_por IS DISTINCT FROM public.app_persona_id() THEN
      RAISE EXCEPTION 'el armado de la habitación lo carga la persona del contexto'
        USING ERRCODE = '23514', CONSTRAINT = 'habitacion_armado_persona_del_contexto';
    END IF;
  ELSIF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
        OR NEW.recurso_id IS DISTINCT FROM OLD.recurso_id OR NEW.armado_id IS DISTINCT FROM OLD.armado_id
        OR NEW.creada_por IS DISTINCT FROM OLD.creada_por OR NEW.dada_de_alta_en IS DISTINCT FROM OLD.dada_de_alta_en OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'de lo que admite una habitación cambia solo si está activo'
      USING ERRCODE = '23514', CONSTRAINT = 'habitacion_armado_inmutable';
  END IF;
  -- Dejar de admitir un armado con una estadía abierta (confirmada o en casa) en esa habitación no se puede: lo impone la base, así dos transacciones a la vez no lo cruzan
  -- (la otra, al confirmar, tomó FOR SHARE esta fila: este cambio espera su fin y recién ahí mira).
  IF TG_OP = 'UPDATE' AND OLD.activa AND NOT NEW.activa AND EXISTS (
    SELECT 1 FROM public.ocupacion_de_agenda o
      JOIN public.estadia e ON e.id = o.estadia_id AND e.empresa_id = o.empresa_id
     WHERE o.empresa_id = NEW.empresa_id AND o.recurso_id = NEW.recurso_id AND o.vigente
       AND e.armado_id = NEW.armado_id AND e.estado IN ('CONFIRMADA', 'EN_CASA')
  ) THEN
    RAISE EXCEPTION 'la habitación tiene estadías abiertas con ese armado'
      USING ERRCODE = '23514', CONSTRAINT = 'habitacion_armado_en_uso';
  END IF;
  IF NEW.activa AND (TG_OP = 'INSERT' OR NOT OLD.activa) AND EXISTS (
    SELECT 1 FROM public.armado a WHERE a.id = NEW.armado_id AND a.empresa_id = NEW.empresa_id AND NOT a.activo
  ) THEN
    RAISE EXCEPTION 'solo se admite un armado activo'
      USING ERRCODE = '23514', CONSTRAINT = 'habitacion_armado_armado_activo';
  END IF;
  IF NEW.activa THEN
    -- Mismo candado que toma quien carga la capacidad del tipo: las plazas del tipo y lo que admite la habitación se comprueban de a una transacción.
    PERFORM pg_advisory_xact_lock(hashtextextended('armado-tipo:' || NEW.empresa_id::text || ':' || (
      SELECT cr.categoria_id::text FROM public.categoria_del_recurso cr WHERE cr.recurso_id = NEW.recurso_id AND cr.empresa_id = NEW.empresa_id
       ORDER BY cr.vigente_desde DESC LIMIT 1), 0));
    SELECT a.plazas INTO v_plazas_del_armado FROM public.armado a WHERE a.id = NEW.armado_id AND a.empresa_id = NEW.empresa_id;
    SELECT c.plazas INTO v_plazas_del_tipo
      FROM public.categoria_del_recurso cr
      JOIN public.capacidad_de_categoria c ON c.categoria_id = cr.categoria_id AND c.empresa_id = cr.empresa_id
     WHERE cr.recurso_id = NEW.recurso_id AND cr.empresa_id = NEW.empresa_id
     ORDER BY cr.vigente_desde DESC, c.vigente_desde DESC
     LIMIT 1;
    IF v_plazas_del_tipo IS NULL OR v_plazas_del_armado > v_plazas_del_tipo THEN
      RAISE EXCEPTION 'las plazas del armado no pueden superar las del tipo de la habitación'
        USING ERRCODE = '23514', CONSTRAINT = 'habitacion_armado_plazas';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

-- A7: una estadía cambia de armado o de cama solo mientras está abierta y sin cambiar de estado. Mismo cuerpo que el de 0173 más las dos columnas nuevas en la lista de lo que no cambia en una transición.
CREATE OR REPLACE FUNCTION estadia_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.creada_por IS DISTINCT FROM OLD.creada_por OR NEW.dado_de_alta_en IS DISTINCT FROM OLD.dado_de_alta_en
     OR NEW.moneda IS DISTINCT FROM OLD.moneda OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'la identidad de una estadía no cambia'
      USING ERRCODE = '23514', CONSTRAINT = 'estadia_inmutable';
  END IF;
  IF OLD.estado IN ('FINALIZADA', 'CANCELADA', 'NO_SHOW') THEN
    RAISE EXCEPTION 'una estadía cerrada no cambia'
      USING ERRCODE = '23514', CONSTRAINT = 'estadia_cerrada';
  END IF;
  IF NEW.estado = OLD.estado THEN
    -- Sin cambio de estado: se corrigen datos o se reprograma. Las columnas de cierre no se tocan.
    IF NEW.entrada_registrada_por IS DISTINCT FROM OLD.entrada_registrada_por OR NEW.entrada_registrada_en IS DISTINCT FROM OLD.entrada_registrada_en
       OR NEW.salida_registrada_por IS DISTINCT FROM OLD.salida_registrada_por OR NEW.salida_registrada_en IS DISTINCT FROM OLD.salida_registrada_en
       OR NEW.cancelada_por IS DISTINCT FROM OLD.cancelada_por OR NEW.cancelada_en IS DISTINCT FROM OLD.cancelada_en
       OR NEW.motivo_de_cancelacion IS DISTINCT FROM OLD.motivo_de_cancelacion
       OR NEW.no_show_por IS DISTINCT FROM OLD.no_show_por OR NEW.no_show_en IS DISTINCT FROM OLD.no_show_en THEN
      RAISE EXCEPTION 'el rastro de un cambio de estado no se reescribe'
        USING ERRCODE = '23514', CONSTRAINT = 'estadia_rastro_inmutable';
    END IF;
    IF OLD.estado = 'EN_CASA' AND NEW.entrada IS DISTINCT FROM OLD.entrada THEN
      RAISE EXCEPTION 'la entrada ya registrada no se mueve'
        USING ERRCODE = '23514', CONSTRAINT = 'estadia_entrada_ya_registrada';
    END IF;
  ELSE
    IF NOT ((OLD.estado = 'CONFIRMADA' AND NEW.estado IN ('EN_CASA', 'CANCELADA', 'NO_SHOW')) OR (OLD.estado = 'EN_CASA' AND NEW.estado = 'FINALIZADA')) THEN
      RAISE EXCEPTION 'transición de estado no permitida: % a %', OLD.estado, NEW.estado
        USING ERRCODE = '23514', CONSTRAINT = 'estadia_transicion';
    END IF;
    -- En una transición solo cambia lo suyo (y, al salir antes, la salida): los datos del huésped, la entrada y la habitación se quedan.
    IF NEW.entrada IS DISTINCT FROM OLD.entrada OR NEW.recurso_id IS DISTINCT FROM OLD.recurso_id OR NEW.titular IS DISTINCT FROM OLD.titular
       OR NEW.telefono IS DISTINCT FROM OLD.telefono OR NEW.email IS DISTINCT FROM OLD.email OR NEW.documento_tipo IS DISTINCT FROM OLD.documento_tipo
       OR NEW.documento_numero IS DISTINCT FROM OLD.documento_numero OR NEW.adultos IS DISTINCT FROM OLD.adultos OR NEW.menores IS DISTINCT FROM OLD.menores
       OR NEW.importe_pactado IS DISTINCT FROM OLD.importe_pactado OR NEW.nota IS DISTINCT FROM OLD.nota
       OR NEW.armado_id IS DISTINCT FROM OLD.armado_id OR NEW.cama_id IS DISTINCT FROM OLD.cama_id
       OR (NEW.estado <> 'FINALIZADA' AND NEW.salida IS DISTINCT FROM OLD.salida)
       OR (NEW.estado = 'FINALIZADA' AND NEW.salida > OLD.salida) THEN
      RAISE EXCEPTION 'un cambio de estado no cambia los datos de la estadía'
        USING ERRCODE = '23514', CONSTRAINT = 'estadia_transicion_pura';
    END IF;
    IF (NEW.estado = 'EN_CASA' AND NEW.entrada_registrada_por IS DISTINCT FROM public.app_persona_id())
       OR (NEW.estado = 'FINALIZADA' AND NEW.salida_registrada_por IS DISTINCT FROM public.app_persona_id())
       OR (NEW.estado = 'CANCELADA' AND NEW.cancelada_por IS DISTINCT FROM public.app_persona_id())
       OR (NEW.estado = 'NO_SHOW' AND NEW.no_show_por IS DISTINCT FROM public.app_persona_id()) THEN
      RAISE EXCEPTION 'el cambio de estado lo hace la persona del contexto'
        USING ERRCODE = '23514', CONSTRAINT = 'estadia_persona_del_contexto';
    END IF;
    IF NEW.estado = 'FINALIZADA' AND (NEW.entrada_registrada_por IS DISTINCT FROM OLD.entrada_registrada_por OR NEW.entrada_registrada_en IS DISTINCT FROM OLD.entrada_registrada_en) THEN
      RAISE EXCEPTION 'el rastro de la entrada no se reescribe'
        USING ERRCODE = '23514', CONSTRAINT = 'estadia_rastro_inmutable';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

-- A6 (R-5), diferido al COMMIT: las ocupaciones vigentes de una estadía con armado son de habitaciones que admiten ese armado. Se dispara al ocupar una habitación y al cambiar el armado de la
-- estadía; lee la estadía de ahora (un disparador diferido recibe la imagen de cuando se encoló). No mira lo que se admite después de reservar: lo ya reservado no se invalida.
CREATE FUNCTION estadia_verificar_armado_admitido() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_estadia uuid;
  v_armado uuid;
  v_recurso uuid;
BEGIN
  IF TG_TABLE_NAME = 'estadia' THEN
    v_estadia := NEW.id;
  ELSE
    v_estadia := NEW.estadia_id;
  END IF;
  IF v_estadia IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT e.armado_id INTO v_armado FROM public.estadia e WHERE e.id = v_estadia AND e.empresa_id = NEW.empresa_id;
  IF v_armado IS NULL THEN
    RETURN NULL;
  END IF;
  -- FOR SHARE: toma la fila de lo que admite cada habitación hasta el fin de esta transacción; quien deja de admitir el armado a la vez espera a este COMMIT y entonces ve la estadía
  -- (o, si fue primero, esta verificación espera su COMMIT y ve que ya no se admite). Si la fila no está activa (o no existe), la estadía no se confirma.
  FOR v_recurso IN
    SELECT DISTINCT o.recurso_id FROM public.ocupacion_de_agenda o
     WHERE o.estadia_id = v_estadia AND o.empresa_id = NEW.empresa_id AND o.vigente
  LOOP
    PERFORM 1 FROM public.habitacion_armado h
     WHERE h.empresa_id = NEW.empresa_id AND h.recurso_id = v_recurso AND h.armado_id = v_armado AND h.activa
       FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'la habitación de una estadía con armado admite ese armado'
        USING ERRCODE = '23514', CONSTRAINT = TG_NAME;
    END IF;
  END LOOP;
  RETURN NULL;
END
$$;

-- Lo activo se exige cuando el valor ENTRA o CAMBIA en la estadía (lo ya cargado no se invalida porque después se desactive): armado activo y, si hay cama, ofrecida por ese armado y activa.
CREATE FUNCTION estadia_exigir_armado_activo() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.armado_id IS NOT DISTINCT FROM OLD.armado_id AND NEW.cama_id IS NOT DISTINCT FROM OLD.cama_id THEN
    RETURN NEW;
  END IF;
  IF NEW.armado_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.armado a WHERE a.id = NEW.armado_id AND a.empresa_id = NEW.empresa_id AND NOT a.activo
  ) THEN
    RAISE EXCEPTION 'el armado de una estadía está activo'
      USING ERRCODE = '23514', CONSTRAINT = 'estadia_armado_activo';
  END IF;
  IF NEW.cama_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.armado_cama ac JOIN public.cama c ON c.id = ac.cama_id AND c.empresa_id = ac.empresa_id
     WHERE ac.empresa_id = NEW.empresa_id AND ac.armado_id = NEW.armado_id AND ac.cama_id = NEW.cama_id AND NOT (ac.activa AND c.activa)
  ) THEN
    RAISE EXCEPTION 'la cama de una estadía está ofrecida y activa'
      USING ERRCODE = '23514', CONSTRAINT = 'estadia_cama_activa';
  END IF;
  RETURN NEW;
END
$$;

-- ORDEN DE LOS CANDADOS (revisado): en habitacion_armado_validar la fila de habitacion_armado ya la tiene tomada el UPDATE y recién después se toma el advisory; esta función toma el advisory y
-- NUNCA pide con bloqueo una fila de habitacion_armado (solo lecturas comunes); estadia_verificar_armado_admitido toma solo FOR SHARE, sin advisory. Quien tiene el advisory nunca espera una fila de
-- habitacion_armado, así que entre ellos no hay ciclo. Lo único que puede darse es el deadlock genérico de dos UPDATE cruzados, que Postgres detecta como error y se reintenta sin riesgo.
-- A4 sostenida: nadie baja las plazas de un tipo (capacidad nueva) ni pasa una habitación a otro tipo dejando un armado admitido con más plazas. Mismo candado que habitacion_armado_validar.
CREATE FUNCTION habitacion_armado_verificar_tipo() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_categoria uuid := NEW.categoria_id;
  v_recurso uuid;
BEGIN
  IF TG_TABLE_NAME = 'categoria_del_recurso' THEN
    v_recurso := NEW.recurso_id;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('armado-tipo:' || NEW.empresa_id::text || ':' || v_categoria::text, 0));
  IF EXISTS (
    SELECT 1
      FROM public.habitacion_armado ha
      JOIN public.armado a ON a.id = ha.armado_id AND a.empresa_id = ha.empresa_id
     WHERE ha.empresa_id = NEW.empresa_id AND ha.activa
       AND (v_recurso IS NULL OR ha.recurso_id = v_recurso)
       AND (SELECT cr.categoria_id FROM public.categoria_del_recurso cr
             WHERE cr.recurso_id = ha.recurso_id AND cr.empresa_id = ha.empresa_id ORDER BY cr.vigente_desde DESC LIMIT 1) = v_categoria
       AND a.plazas > COALESCE((SELECT c.plazas FROM public.capacidad_de_categoria c
                                 WHERE c.categoria_id = v_categoria AND c.empresa_id = NEW.empresa_id ORDER BY c.vigente_desde DESC LIMIT 1), 0)
  ) THEN
    RAISE EXCEPTION 'las plazas del tipo no pueden quedar por debajo de las de un armado que sus habitaciones admiten'
      USING ERRCODE = '23514', CONSTRAINT = 'capacidad_bajo_armados';
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER armado_alta BEFORE INSERT ON armado FOR EACH ROW EXECUTE FUNCTION armado_validar_alta();
CREATE TRIGGER armado_cambio BEFORE UPDATE ON armado FOR EACH ROW EXECUTE FUNCTION armado_validar_cambio();
CREATE TRIGGER armado_version BEFORE UPDATE ON armado FOR EACH ROW EXECUTE FUNCTION fijar_version_y_fecha();
CREATE TRIGGER armado_sin_borrado BEFORE DELETE ON armado FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER armado_sin_truncate BEFORE TRUNCATE ON armado FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

CREATE TRIGGER cama_alta BEFORE INSERT ON cama FOR EACH ROW EXECUTE FUNCTION cama_validar_alta();
CREATE TRIGGER cama_cambio BEFORE UPDATE ON cama FOR EACH ROW EXECUTE FUNCTION cama_validar_cambio();
CREATE TRIGGER cama_version BEFORE UPDATE ON cama FOR EACH ROW EXECUTE FUNCTION fijar_version_y_fecha();
CREATE TRIGGER cama_sin_borrado BEFORE DELETE ON cama FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER cama_sin_truncate BEFORE TRUNCATE ON cama FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

CREATE TRIGGER armado_cama_alta BEFORE INSERT ON armado_cama FOR EACH ROW EXECUTE FUNCTION armado_cama_validar_alta();
CREATE TRIGGER armado_cama_cambio BEFORE UPDATE ON armado_cama FOR EACH ROW EXECUTE FUNCTION armado_cama_validar_cambio();
CREATE TRIGGER armado_cama_version BEFORE UPDATE ON armado_cama FOR EACH ROW EXECUTE FUNCTION fijar_version_y_fecha();
CREATE TRIGGER armado_cama_sin_borrado BEFORE DELETE ON armado_cama FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER armado_cama_sin_truncate BEFORE TRUNCATE ON armado_cama FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

CREATE TRIGGER habitacion_armado_validar BEFORE INSERT OR UPDATE ON habitacion_armado FOR EACH ROW EXECUTE FUNCTION habitacion_armado_validar();
CREATE TRIGGER habitacion_armado_version BEFORE UPDATE ON habitacion_armado FOR EACH ROW EXECUTE FUNCTION fijar_version_y_fecha();
CREATE TRIGGER habitacion_armado_sin_borrado BEFORE DELETE ON habitacion_armado FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER habitacion_armado_sin_truncate BEFORE TRUNCATE ON habitacion_armado FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

CREATE TRIGGER estadia_armado_activo BEFORE INSERT OR UPDATE OF armado_id, cama_id ON estadia FOR EACH ROW EXECUTE FUNCTION estadia_exigir_armado_activo();
CREATE TRIGGER capacidad_verifica_armados AFTER INSERT ON capacidad_de_categoria FOR EACH ROW EXECUTE FUNCTION habitacion_armado_verificar_tipo();
CREATE TRIGGER categoria_del_recurso_verifica_armados AFTER INSERT ON categoria_del_recurso FOR EACH ROW EXECUTE FUNCTION habitacion_armado_verificar_tipo();

CREATE CONSTRAINT TRIGGER estadia_con_armado_admitido AFTER INSERT OR UPDATE OF armado_id ON estadia
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION estadia_verificar_armado_admitido();
CREATE CONSTRAINT TRIGGER ocupacion_con_armado_admitido AFTER INSERT ON ocupacion_de_agenda
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION estadia_verificar_armado_admitido();

-- ---------------------------------------------------------------------------------------------
-- Privilegios: por columna, y nadie recibe DELETE. Solo la aplicación.
-- ---------------------------------------------------------------------------------------------
REVOKE ALL ON armado, cama, armado_cama, habitacion_armado FROM PUBLIC;
GRANT SELECT ON armado, cama, armado_cama, habitacion_armado TO pedernal_app;
GRANT INSERT (id, empresa_id, nombre, plazas, orden, creado_por, dado_de_alta_en) ON armado TO pedernal_app;
GRANT UPDATE (nombre, orden, activo) ON armado TO pedernal_app;
GRANT INSERT (id, empresa_id, nombre, descripcion, orden, creada_por, dada_de_alta_en) ON cama TO pedernal_app;
GRANT UPDATE (nombre, descripcion, orden, activa) ON cama TO pedernal_app;
GRANT INSERT (id, empresa_id, armado_id, cama_id, orden, creada_por, dada_de_alta_en) ON armado_cama TO pedernal_app;
GRANT UPDATE (orden, activa) ON armado_cama TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, recurso_id, armado_id, creada_por, dada_de_alta_en) ON habitacion_armado TO pedernal_app;
GRANT UPDATE (activa) ON habitacion_armado TO pedernal_app;
GRANT INSERT (armado_id, cama_id) ON estadia TO pedernal_app;
GRANT UPDATE (armado_id, cama_id) ON estadia TO pedernal_app;

-- ---------------------------------------------------------------------------------------------
-- RLS: activa y forzada; una política por comando
-- ---------------------------------------------------------------------------------------------
ALTER TABLE armado ENABLE ROW LEVEL SECURITY;
ALTER TABLE armado FORCE ROW LEVEL SECURITY;
ALTER TABLE cama ENABLE ROW LEVEL SECURITY;
ALTER TABLE cama FORCE ROW LEVEL SECURITY;
ALTER TABLE armado_cama ENABLE ROW LEVEL SECURITY;
ALTER TABLE armado_cama FORCE ROW LEVEL SECURITY;
ALTER TABLE habitacion_armado ENABLE ROW LEVEL SECURITY;
ALTER TABLE habitacion_armado FORCE ROW LEVEL SECURITY;

CREATE POLICY armado_app_leer ON armado FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY armado_app_alta ON armado FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY armado_app_cambiar ON armado FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));

CREATE POLICY cama_app_leer ON cama FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY cama_app_alta ON cama FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY cama_app_cambiar ON cama FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));

CREATE POLICY armado_cama_app_leer ON armado_cama FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY armado_cama_app_alta ON armado_cama FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY armado_cama_app_cambiar ON armado_cama FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));

CREATE POLICY habitacion_armado_app_leer ON habitacion_armado FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY habitacion_armado_app_alta ON habitacion_armado FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY habitacion_armado_app_cambiar ON habitacion_armado FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
