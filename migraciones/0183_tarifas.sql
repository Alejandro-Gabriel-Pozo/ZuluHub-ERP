-- 0183_tarifas: las TARIFAS de una sucursal (tramo T2 de la cadena del dinero de Reservas, PR-R8; plan v3 `00-cadena-del-dinero-v3.md` y PR-RES-3 §3 del repositorio de documentos).
-- Es ADITIVA: cinco tablas nuevas, ninguna columna en tablas existentes y ninguna función existente se reemplaza. No mueve plata: guarda la lista de precios; la reserva copia el precio
-- de cada noche (la «foto») en el tramo T3, no acá.
--
-- Reglas de esta migración (las mismas de 0001 a 0182):
--  * Su reversión es un script aparte, revisado y DESTRUCTIVO si hay datos: `migraciones/reversiones/0183_revertir_tarifas.sql`. FRENA (55000) si alguna tabla tiene filas.
--  * Ninguna función SECURITY DEFINER. Toda función fija `search_path = pg_catalog, public, pg_temp` y califica sus tablas con `public.`.
--  * Nadie recibe DELETE ni TRUNCATE; los disparadores los frenan aun al dueño de la base. Nada se borra: un período o un feriado se dan de baja (una sola vez); un valor o una regla se
--    retiran con una fila nueva. INSERT y UPDATE por columna. RLS activa y FORZADA, una política por comando, ninguna `FOR ALL`. Solo la aplicación recibe privilegios.
--  * Toda única de una tabla con `empresa_id` lo incluye y toda clave foránea entre tablas de empresa es COMPUESTA (con la sucursal cuando la tabla la tiene): un tipo de habitación de otra
--    sucursal, o un producto de otra empresa, no se puede usar en una tarifa.
--  * La persona es la del contexto firmado (`app_persona_id()`), nunca la que mande el navegador. La auditoría la escribe el caso de uso en la misma transacción.
--  * Los nombres se validan con la LISTA DE PERMITIDOS de 0025 (`texto_de_catalogo_valido`). Dinero `numeric(18,2)` en pesos (`ARS`), nunca un decimal flotante.
--  * Tablas nuevas con `DEFAULT uuidv7()` (regla del 13/12/2026, desde 0180). El id lo manda la app igual: es la clave de idempotencia del alta.
--  * DEPENDE de 0001, 0005, 0007, 0025, 0168 (tipos de habitación) y 0172 (`btree_gist`); se comprueba al empezar.
--
-- Decisiones de diseño (probadas por `test/integracion/tarifas-migracion.test.ts`):
--  T1. La tarifa es de UNA sucursal (como el tipo de habitación al que pone precio). Nombre único por sucursal sin distinguir mayúsculas (orden ICU de 0005, como 0168 H1).
--  T2. `unidad_de_cobro` es INMUTABLE (D-14 del dueño). Hoy solo `UNIDAD_NOCHE` (decisión del dueño del 08/12/2026: la primera entrega de Reservas es solo hotel); por persona, por salida o por mes se agregan ampliando el CHECK.
--  T3. `redondeo` es obligatorio y sin valor por defecto (decisión del 19/11: «a $100 o a $1.000»); se aplica solo al resultado de una regla de PORCENTAJE (`cotizar`, mitad hacia arriba).
--  T4. Los períodos de una misma tarifa no se superponen: EXCLUSIÓN en la base entre los vigentes. Un período nace vigente y se da de baja UNA vez, con quién y cuándo; nunca se edita.
--  T5. `valor_de_tarifa` y `regla_de_tarifa` son de SOLO INSERCIÓN con `vigente_desde` (el patrón de `precio_de_venta`, 0025): rige la fila más reciente de cada combinación; retirar un valor
--      o una regla es una fila nueva sin importe. Así lo cargado antes queda como rastro y el informe sabe qué precio regía cada día.
--  T6. Clave de ocupación (D-11): `ADULTOS` con la cantidad (1 adulto 130, 2 adultos 140: son dos precios totales de la habitación) o `MENOR` (precio por menor y noche, el suplemento,
--      con su propio producto; puede ser $ 0). La estadía ya guarda adultos y menores (0173): no hay tabla de franjas.
--  T7. Cada valor y cada regla apuntan a un producto VENDIBLE del catálogo (D-41: el catálogo da la alícuota y el nombre en el ticket).
--  T8. Regla: por día de la semana (1 = lunes … 7 = domingo, ISO) o por feriado de la sucursal; tipo PORCENTAJE (−100 a +1000), SUMA_FIJA (con signo) o REEMPLAZO (≥ 0). REEMPLAZO exige
--      tipo de habitación y ocupación: un precio de reemplazo único para todos los tipos no tiene sentido.
--  T9. Feriado: de la sucursal, cargado a mano (sin lista nacional automática); único entre vigentes por (sucursal, fecha); se da de baja una vez.
--  T10. Lo que se escribe en un valor o una regla exige su período VIGENTE (se lee con FOR SHARE: quien lo da de baja a la vez espera o falla).
--  T11. Fechas civiles entre 2000 y 2200; un período dura de 1 a 366 noches.
--  T12. `vigente_desde` de valores y reglas lo fija la BASE (`now()`, la hora de la transacción) y no está en el GRANT: nadie carga un precio con fecha pasada para reescribir qué regía
--      un día, ni uno programado a futuro (las temporadas se hacen con períodos). Dos cargas de la misma tarifa se serializan en el caso de uso (la tarifa FOR UPDATE y su versión).
--  T13. Las listas de opciones de un CHECK van dentro de `COALESCE(…, false)`: un CHECK que da NULL (una columna nula comparada) PASA en Postgres; así una combinación
--      incompleta (adultos vacío con clave ADULTOS, regla sin tipo con valor) se rechaza en vez de colarse.

DO $$
BEGIN
  IF to_regclass('public.empresa') IS NULL OR to_regclass('public.sucursal') IS NULL OR to_regclass('public.persona') IS NULL
     OR to_regclass('public.producto') IS NULL OR to_regclass('public.categoria_de_recurso') IS NULL
     OR to_regprocedure('public.fijar_version_y_fecha()') IS NULL OR to_regprocedure('public.solo_insercion()') IS NULL
     OR to_regprocedure('public.sin_borrado()') IS NULL OR to_regprocedure('public.empresa_operable(uuid)') IS NULL
     OR to_regprocedure('public.app_persona_id()') IS NULL OR to_regprocedure('public.app_empresa_id()') IS NULL
     OR to_regprocedure('public.texto_de_catalogo_valido(text, integer)') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_collation WHERE collname = 'sucursal_nombre_ci' AND collnamespace = 'public'::regnamespace) THEN
    RAISE EXCEPTION 'las tarifas requieren 0001, 0005, 0007, 0025 y 0168 aplicadas antes (sucursal, orden de nombres, contexto, borrado, texto, producto y tipos de habitación)'
      USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'btree_gist') THEN
    RAISE EXCEPTION 'las tarifas requieren 0172 aplicada antes (la extensión btree_gist, para la exclusión de períodos)'
      USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.tarifa') IS NOT NULL OR to_regclass('public.periodo_de_tarifa') IS NOT NULL OR to_regclass('public.valor_de_tarifa') IS NOT NULL
     OR to_regclass('public.regla_de_tarifa') IS NOT NULL OR to_regclass('public.feriado') IS NOT NULL THEN
    RAISE EXCEPTION 'las tarifas nacen en 0183: alguna de sus tablas ya existe (alguien la creó a mano); hay que revisarla antes de migrar'
      USING ERRCODE = '55000';
  END IF;
END
$$;

-- ---------------------------------------------------------------------------------------------
-- La tarifa (T1, T2, T3)
-- ---------------------------------------------------------------------------------------------
CREATE TABLE tarifa (
  id              uuid NOT NULL DEFAULT uuidv7(),   -- lo manda la app: es la idempotencia del alta
  empresa_id      uuid NOT NULL,
  sucursal_id     uuid NOT NULL,
  nombre          text NOT NULL,
  unidad_de_cobro text NOT NULL,                    -- T2: sin DEFAULT a propósito
  redondeo        numeric(6,2) NOT NULL,            -- T3: sin DEFAULT a propósito
  estado          text NOT NULL DEFAULT 'ACTIVA',
  creada_en       timestamptz NOT NULL,             -- el `ahora` de la aplicación, no now()
  creada_por      uuid NOT NULL,
  creado_en       timestamptz NOT NULL DEFAULT now(),
  actualizado_en  timestamptz NOT NULL DEFAULT now(),
  version         integer NOT NULL DEFAULT 1,
  CONSTRAINT tarifa_pkey PRIMARY KEY (id),
  CONSTRAINT tarifa_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT tarifa_id_empresa_sucursal_uk UNIQUE (id, empresa_id, sucursal_id),
  CONSTRAINT tarifa_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT tarifa_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES sucursal (id, empresa_id),
  CONSTRAINT tarifa_creada_por_fkey FOREIGN KEY (creada_por) REFERENCES persona (id),
  CONSTRAINT tarifa_nombre_ck CHECK (texto_de_catalogo_valido(nombre, 80)),
  CONSTRAINT tarifa_unidad_ck CHECK (unidad_de_cobro IN ('UNIDAD_NOCHE')),
  CONSTRAINT tarifa_redondeo_ck CHECK (redondeo IN (0.01, 1, 10, 100, 1000)),
  CONSTRAINT tarifa_estado_ck CHECK (estado IN ('ACTIVA', 'PAUSADA'))
);
CREATE UNIQUE INDEX tarifa_nombre_uk ON tarifa (empresa_id, sucursal_id, nombre COLLATE sucursal_nombre_ci);

-- ---------------------------------------------------------------------------------------------
-- Los períodos (temporadas) de una tarifa (T4, T11)
-- ---------------------------------------------------------------------------------------------
CREATE TABLE periodo_de_tarifa (
  id               uuid NOT NULL DEFAULT uuidv7(),   -- lo manda la app: es la idempotencia del alta
  empresa_id       uuid NOT NULL,
  sucursal_id      uuid NOT NULL,
  tarifa_id        uuid NOT NULL,
  noches           daterange NOT NULL,              -- [primera noche, día siguiente a la última)
  vigente          boolean NOT NULL DEFAULT true,
  cargado_en       timestamptz NOT NULL,
  cargado_por      uuid NOT NULL,
  dado_de_baja_en  timestamptz,
  dado_de_baja_por uuid,
  creado_en        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT periodo_de_tarifa_pkey PRIMARY KEY (id),
  CONSTRAINT periodo_id_empresa_tarifa_uk UNIQUE (id, empresa_id, tarifa_id),
  CONSTRAINT periodo_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT periodo_tarifa_fkey FOREIGN KEY (tarifa_id, empresa_id, sucursal_id) REFERENCES tarifa (id, empresa_id, sucursal_id),
  CONSTRAINT periodo_cargado_por_fkey FOREIGN KEY (cargado_por) REFERENCES persona (id),
  CONSTRAINT periodo_dado_de_baja_por_fkey FOREIGN KEY (dado_de_baja_por) REFERENCES persona (id),
  CONSTRAINT periodo_noches_ck CHECK (
    NOT isempty(noches) AND lower_inc(noches) AND NOT upper_inc(noches) AND NOT lower_inf(noches) AND NOT upper_inf(noches)
    AND lower(noches) >= date '2000-01-01' AND upper(noches) <= date '2201-01-01'
    AND upper(noches) - lower(noches) BETWEEN 1 AND 366
  ),
  CONSTRAINT periodo_baja_ck CHECK (vigente = (dado_de_baja_en IS NULL AND dado_de_baja_por IS NULL)),
  CONSTRAINT periodo_sin_superposicion EXCLUDE USING gist (
    empresa_id WITH =, tarifa_id WITH =, noches WITH &&
  ) WHERE (vigente)
);

-- ---------------------------------------------------------------------------------------------
-- Los valores: precio de la noche por período, tipo de habitación, producto y ocupación (T5, T6, T7)
-- ---------------------------------------------------------------------------------------------
CREATE TABLE valor_de_tarifa (
  id                 uuid NOT NULL DEFAULT uuidv7(),   -- lo manda la app: es la idempotencia de la carga
  empresa_id         uuid NOT NULL,
  sucursal_id        uuid NOT NULL,
  tarifa_id          uuid NOT NULL,
  periodo_id         uuid NOT NULL,
  categoria_id       uuid NOT NULL,                   -- el tipo de habitación
  producto_id        uuid NOT NULL,                   -- el concepto (Alojamiento, Desayuno, Suplemento por menor…)
  clave_de_ocupacion text NOT NULL,
  adultos            smallint,
  importe            numeric(18,2),                   -- NULL = retirado desde `vigente_desde` (T5)
  moneda             char(3) NOT NULL DEFAULT 'ARS',
  vigente_desde      timestamptz NOT NULL DEFAULT now(),   -- T12: la hora de la transacción; la app no la escribe
  cargado_por        uuid NOT NULL,
  creado_en          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT valor_de_tarifa_pkey PRIMARY KEY (id),
  CONSTRAINT valor_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT valor_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT valor_tarifa_fkey FOREIGN KEY (tarifa_id, empresa_id, sucursal_id) REFERENCES tarifa (id, empresa_id, sucursal_id),
  CONSTRAINT valor_periodo_fkey FOREIGN KEY (periodo_id, empresa_id, tarifa_id) REFERENCES periodo_de_tarifa (id, empresa_id, tarifa_id),
  CONSTRAINT valor_categoria_fkey FOREIGN KEY (categoria_id, empresa_id, sucursal_id) REFERENCES categoria_de_recurso (id, empresa_id, sucursal_id),
  CONSTRAINT valor_producto_fkey FOREIGN KEY (producto_id, empresa_id) REFERENCES producto (id, empresa_id),
  CONSTRAINT valor_cargado_por_fkey FOREIGN KEY (cargado_por) REFERENCES persona (id),
  CONSTRAINT valor_clave_ck CHECK (COALESCE(
    (clave_de_ocupacion = 'ADULTOS' AND adultos BETWEEN 1 AND 99) OR (clave_de_ocupacion = 'MENOR' AND adultos IS NULL), false
  )),
  CONSTRAINT valor_importe_ck CHECK (importe IS NULL OR (importe >= 0 AND importe < 1000000000)),
  CONSTRAINT valor_moneda_ck CHECK (moneda = 'ARS'),
  CONSTRAINT valor_vigencia_uk UNIQUE NULLS NOT DISTINCT (empresa_id, periodo_id, categoria_id, producto_id, clave_de_ocupacion, adultos, vigente_desde)
);
CREATE INDEX valor_vigente_idx ON valor_de_tarifa (empresa_id, tarifa_id, periodo_id, categoria_id, vigente_desde DESC);

-- ---------------------------------------------------------------------------------------------
-- Las reglas por día de la semana y por feriado dentro de un período (T5, T7, T8)
-- ---------------------------------------------------------------------------------------------
CREATE TABLE regla_de_tarifa (
  id                 uuid NOT NULL DEFAULT uuidv7(),   -- lo manda la app: es la idempotencia de la carga
  empresa_id         uuid NOT NULL,
  sucursal_id        uuid NOT NULL,
  tarifa_id          uuid NOT NULL,
  periodo_id         uuid NOT NULL,
  cuando             text NOT NULL,
  dia_de_semana      smallint,                        -- 1 = lunes … 7 = domingo (ISO)
  producto_id        uuid NOT NULL,
  categoria_id       uuid,                            -- NULL = todos los tipos de la tarifa
  clave_de_ocupacion text,                            -- NULL = todas las ocupaciones
  adultos            smallint,                        -- NULL = cualquier cantidad
  tipo_de_regla      text,                            -- NULL = retirada desde `vigente_desde` (T5)
  valor              numeric(18,2),
  vigente_desde      timestamptz NOT NULL DEFAULT now(),   -- T12
  cargada_por        uuid NOT NULL,
  creado_en          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT regla_de_tarifa_pkey PRIMARY KEY (id),
  CONSTRAINT regla_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT regla_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT regla_tarifa_fkey FOREIGN KEY (tarifa_id, empresa_id, sucursal_id) REFERENCES tarifa (id, empresa_id, sucursal_id),
  CONSTRAINT regla_periodo_fkey FOREIGN KEY (periodo_id, empresa_id, tarifa_id) REFERENCES periodo_de_tarifa (id, empresa_id, tarifa_id),
  CONSTRAINT regla_categoria_fkey FOREIGN KEY (categoria_id, empresa_id, sucursal_id) REFERENCES categoria_de_recurso (id, empresa_id, sucursal_id),
  CONSTRAINT regla_producto_fkey FOREIGN KEY (producto_id, empresa_id) REFERENCES producto (id, empresa_id),
  CONSTRAINT regla_cargada_por_fkey FOREIGN KEY (cargada_por) REFERENCES persona (id),
  CONSTRAINT regla_cuando_ck CHECK (COALESCE(
    (cuando = 'DIA_DE_SEMANA' AND dia_de_semana BETWEEN 1 AND 7) OR (cuando = 'FERIADO' AND dia_de_semana IS NULL), false
  )),
  CONSTRAINT regla_ocupacion_ck CHECK (COALESCE(
    (clave_de_ocupacion IS NULL AND adultos IS NULL)
    OR (clave_de_ocupacion = 'ADULTOS' AND (adultos IS NULL OR adultos BETWEEN 1 AND 99))
    OR (clave_de_ocupacion = 'MENOR' AND adultos IS NULL), false
  )),
  CONSTRAINT regla_tipo_ck CHECK (COALESCE(
    (tipo_de_regla IS NULL AND valor IS NULL)
    OR (tipo_de_regla = 'PORCENTAJE' AND valor BETWEEN -100 AND 1000)
    OR (tipo_de_regla = 'SUMA_FIJA' AND valor > -1000000000 AND valor < 1000000000 AND valor <> 0)
    OR (tipo_de_regla = 'REEMPLAZO' AND valor >= 0 AND valor < 1000000000
        AND categoria_id IS NOT NULL AND clave_de_ocupacion IS NOT NULL AND (clave_de_ocupacion = 'MENOR' OR adultos IS NOT NULL)), false
  )),
  CONSTRAINT regla_vigencia_uk UNIQUE NULLS NOT DISTINCT (
    empresa_id, periodo_id, cuando, dia_de_semana, producto_id, categoria_id, clave_de_ocupacion, adultos, vigente_desde
  )
);
CREATE INDEX regla_vigente_idx ON regla_de_tarifa (empresa_id, tarifa_id, periodo_id, vigente_desde DESC);

-- ---------------------------------------------------------------------------------------------
-- Los feriados de la sucursal (T9)
-- ---------------------------------------------------------------------------------------------
CREATE TABLE feriado (
  id               uuid NOT NULL DEFAULT uuidv7(),   -- lo manda la app: es la idempotencia del alta
  empresa_id       uuid NOT NULL,
  sucursal_id      uuid NOT NULL,
  fecha            date NOT NULL,
  nombre           text NOT NULL,
  vigente          boolean NOT NULL DEFAULT true,
  cargado_en       timestamptz NOT NULL,
  cargado_por      uuid NOT NULL,
  dado_de_baja_en  timestamptz,
  dado_de_baja_por uuid,
  creado_en        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT feriado_pkey PRIMARY KEY (id),
  CONSTRAINT feriado_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT feriado_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT feriado_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES sucursal (id, empresa_id),
  CONSTRAINT feriado_cargado_por_fkey FOREIGN KEY (cargado_por) REFERENCES persona (id),
  CONSTRAINT feriado_dado_de_baja_por_fkey FOREIGN KEY (dado_de_baja_por) REFERENCES persona (id),
  CONSTRAINT feriado_fecha_ck CHECK (fecha BETWEEN date '2000-01-01' AND date '2200-12-31'),
  CONSTRAINT feriado_nombre_ck CHECK (texto_de_catalogo_valido(nombre, 80)),
  CONSTRAINT feriado_baja_ck CHECK (vigente = (dado_de_baja_en IS NULL AND dado_de_baja_por IS NULL))
);
CREATE UNIQUE INDEX feriado_vigente_uk ON feriado (empresa_id, sucursal_id, fecha) WHERE (vigente);

-- ---------------------------------------------------------------------------------------------
-- Disparadores
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION tarifa_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.creada_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la tarifa la da de alta la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'tarifa_persona_del_contexto';
  END IF;
  IF NEW.estado <> 'ACTIVA' THEN
    RAISE EXCEPTION 'una tarifa nace activa'
      USING ERRCODE = '23514', CONSTRAINT = 'tarifa_nace_activa';
  END IF;
  RETURN NEW;
END
$$;

-- T2: la unidad de cobro no cambia nunca; tampoco la identidad.
CREATE FUNCTION tarifa_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.unidad_de_cobro IS DISTINCT FROM OLD.unidad_de_cobro THEN
    RAISE EXCEPTION 'la unidad de cobro de una tarifa no se puede cambiar'
      USING ERRCODE = '23514', CONSTRAINT = 'tarifa_unidad_inmutable';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.creada_en IS DISTINCT FROM OLD.creada_en OR NEW.creada_por IS DISTINCT FROM OLD.creada_por OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'la identidad de una tarifa no se puede cambiar'
      USING ERRCODE = '23514', CONSTRAINT = 'tarifa_inmutable';
  END IF;
  RETURN NEW;
END
$$;

-- Períodos y feriados: nacen vigentes, por la persona del contexto.
CREATE FUNCTION periodo_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.cargado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el período lo carga la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'periodo_persona_del_contexto';
  END IF;
  IF NOT NEW.vigente THEN
    RAISE EXCEPTION 'un período nace vigente'
      USING ERRCODE = '23514', CONSTRAINT = 'periodo_nace_vigente';
  END IF;
  RETURN NEW;
END
$$;

-- T4: lo único que cambia de un período es su baja, una sola vez y por la persona del contexto.
CREATE FUNCTION periodo_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.tarifa_id IS DISTINCT FROM OLD.tarifa_id OR NEW.noches IS DISTINCT FROM OLD.noches
     OR NEW.cargado_en IS DISTINCT FROM OLD.cargado_en OR NEW.cargado_por IS DISTINCT FROM OLD.cargado_por OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'un período no se edita: se da de baja y se carga otro'
      USING ERRCODE = '23514', CONSTRAINT = 'periodo_inmutable';
  END IF;
  IF NOT OLD.vigente OR NEW.vigente THEN
    RAISE EXCEPTION 'un período se da de baja una sola vez'
      USING ERRCODE = '23514', CONSTRAINT = 'periodo_baja_una_vez';
  END IF;
  IF NEW.dado_de_baja_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el período lo da de baja la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'periodo_persona_del_contexto';
  END IF;
  RETURN NEW;
END
$$;

-- T7 y T10: el valor lo carga la persona del contexto, en un período vigente y para un producto VENDIBLE que se vende.
CREATE FUNCTION valor_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.cargado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el valor lo carga la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'valor_persona_del_contexto';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.periodo_de_tarifa p
     WHERE p.id = NEW.periodo_id AND p.empresa_id = NEW.empresa_id AND p.vigente
       FOR SHARE
  ) THEN
    RAISE EXCEPTION 'no se cargan valores en un período dado de baja'
      USING ERRCODE = '23514', CONSTRAINT = 'valor_periodo_vigente';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.producto pr
     WHERE pr.id = NEW.producto_id AND pr.empresa_id = NEW.empresa_id AND pr.clase_de_uso = 'VENDIBLE' AND pr.se_vende
  ) THEN
    RAISE EXCEPTION 'el concepto de una tarifa es un producto vendible del catálogo'
      USING ERRCODE = '23514', CONSTRAINT = 'valor_producto_vendible';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION regla_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.cargada_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la regla la carga la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'regla_persona_del_contexto';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.periodo_de_tarifa p
     WHERE p.id = NEW.periodo_id AND p.empresa_id = NEW.empresa_id AND p.vigente
       FOR SHARE
  ) THEN
    RAISE EXCEPTION 'no se cargan reglas en un período dado de baja'
      USING ERRCODE = '23514', CONSTRAINT = 'regla_periodo_vigente';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.producto pr
     WHERE pr.id = NEW.producto_id AND pr.empresa_id = NEW.empresa_id AND pr.clase_de_uso = 'VENDIBLE' AND pr.se_vende
  ) THEN
    RAISE EXCEPTION 'el concepto de una regla es un producto vendible del catálogo'
      USING ERRCODE = '23514', CONSTRAINT = 'regla_producto_vendible';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION feriado_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.cargado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el feriado lo carga la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'feriado_persona_del_contexto';
  END IF;
  IF NOT NEW.vigente THEN
    RAISE EXCEPTION 'un feriado nace vigente'
      USING ERRCODE = '23514', CONSTRAINT = 'feriado_nace_vigente';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION feriado_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.fecha IS DISTINCT FROM OLD.fecha OR NEW.nombre IS DISTINCT FROM OLD.nombre
     OR NEW.cargado_en IS DISTINCT FROM OLD.cargado_en OR NEW.cargado_por IS DISTINCT FROM OLD.cargado_por OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'un feriado no se edita: se da de baja y se carga otro'
      USING ERRCODE = '23514', CONSTRAINT = 'feriado_inmutable';
  END IF;
  IF NOT OLD.vigente OR NEW.vigente THEN
    RAISE EXCEPTION 'un feriado se da de baja una sola vez'
      USING ERRCODE = '23514', CONSTRAINT = 'feriado_baja_una_vez';
  END IF;
  IF NEW.dado_de_baja_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el feriado lo da de baja la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'feriado_persona_del_contexto';
  END IF;
  RETURN NEW;
END
$$;

-- El orden de los BEFORE de un mismo evento es el alfabético: la validación antes de la versión.
CREATE TRIGGER tarifa_alta BEFORE INSERT ON tarifa FOR EACH ROW EXECUTE FUNCTION tarifa_validar_alta();
CREATE TRIGGER tarifa_cambio BEFORE UPDATE ON tarifa FOR EACH ROW EXECUTE FUNCTION tarifa_validar_cambio();
CREATE TRIGGER tarifa_version BEFORE UPDATE ON tarifa FOR EACH ROW EXECUTE FUNCTION fijar_version_y_fecha();
CREATE TRIGGER tarifa_sin_borrado BEFORE DELETE ON tarifa FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER tarifa_sin_truncate BEFORE TRUNCATE ON tarifa FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

CREATE TRIGGER periodo_alta BEFORE INSERT ON periodo_de_tarifa FOR EACH ROW EXECUTE FUNCTION periodo_validar_alta();
CREATE TRIGGER periodo_cambio BEFORE UPDATE ON periodo_de_tarifa FOR EACH ROW EXECUTE FUNCTION periodo_validar_cambio();
CREATE TRIGGER periodo_sin_borrado BEFORE DELETE ON periodo_de_tarifa FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER periodo_sin_truncate BEFORE TRUNCATE ON periodo_de_tarifa FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

CREATE TRIGGER valor_alta BEFORE INSERT ON valor_de_tarifa FOR EACH ROW EXECUTE FUNCTION valor_validar_alta();
CREATE TRIGGER valor_solo_insercion BEFORE UPDATE OR DELETE ON valor_de_tarifa FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER valor_sin_truncate BEFORE TRUNCATE ON valor_de_tarifa FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

CREATE TRIGGER regla_alta BEFORE INSERT ON regla_de_tarifa FOR EACH ROW EXECUTE FUNCTION regla_validar_alta();
CREATE TRIGGER regla_solo_insercion BEFORE UPDATE OR DELETE ON regla_de_tarifa FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER regla_sin_truncate BEFORE TRUNCATE ON regla_de_tarifa FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

CREATE TRIGGER feriado_alta BEFORE INSERT ON feriado FOR EACH ROW EXECUTE FUNCTION feriado_validar_alta();
CREATE TRIGGER feriado_cambio BEFORE UPDATE ON feriado FOR EACH ROW EXECUTE FUNCTION feriado_validar_cambio();
CREATE TRIGGER feriado_sin_borrado BEFORE DELETE ON feriado FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER feriado_sin_truncate BEFORE TRUNCATE ON feriado FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

-- ---------------------------------------------------------------------------------------------
-- Privilegios: por columna, y nadie recibe DELETE. Solo la aplicación.
-- ---------------------------------------------------------------------------------------------
REVOKE ALL ON tarifa, periodo_de_tarifa, valor_de_tarifa, regla_de_tarifa, feriado FROM PUBLIC;
GRANT SELECT ON tarifa, periodo_de_tarifa, valor_de_tarifa, regla_de_tarifa, feriado TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, nombre, unidad_de_cobro, redondeo, creada_en, creada_por) ON tarifa TO pedernal_app;
GRANT UPDATE (nombre, redondeo, estado) ON tarifa TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, tarifa_id, noches, cargado_en, cargado_por) ON periodo_de_tarifa TO pedernal_app;
GRANT UPDATE (vigente, dado_de_baja_en, dado_de_baja_por) ON periodo_de_tarifa TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, tarifa_id, periodo_id, categoria_id, producto_id, clave_de_ocupacion, adultos, importe, cargado_por)
  ON valor_de_tarifa TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, tarifa_id, periodo_id, cuando, dia_de_semana, producto_id, categoria_id, clave_de_ocupacion, adultos, tipo_de_regla, valor,
              cargada_por) ON regla_de_tarifa TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, fecha, nombre, cargado_en, cargado_por) ON feriado TO pedernal_app;
GRANT UPDATE (vigente, dado_de_baja_en, dado_de_baja_por) ON feriado TO pedernal_app;

-- ---------------------------------------------------------------------------------------------
-- RLS: activa y forzada; una política por comando
-- ---------------------------------------------------------------------------------------------
ALTER TABLE tarifa ENABLE ROW LEVEL SECURITY;
ALTER TABLE tarifa FORCE ROW LEVEL SECURITY;
ALTER TABLE periodo_de_tarifa ENABLE ROW LEVEL SECURITY;
ALTER TABLE periodo_de_tarifa FORCE ROW LEVEL SECURITY;
ALTER TABLE valor_de_tarifa ENABLE ROW LEVEL SECURITY;
ALTER TABLE valor_de_tarifa FORCE ROW LEVEL SECURITY;
ALTER TABLE regla_de_tarifa ENABLE ROW LEVEL SECURITY;
ALTER TABLE regla_de_tarifa FORCE ROW LEVEL SECURITY;
ALTER TABLE feriado ENABLE ROW LEVEL SECURITY;
ALTER TABLE feriado FORCE ROW LEVEL SECURITY;

CREATE POLICY tarifa_app_leer ON tarifa FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY tarifa_app_alta ON tarifa FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
-- `FOR UPDATE` (quien edita la tarifa o algo de ella: serializa las ediciones) y el cambio pasan por esta política.
CREATE POLICY tarifa_app_cambiar ON tarifa FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));

CREATE POLICY periodo_app_leer ON periodo_de_tarifa FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY periodo_app_alta ON periodo_de_tarifa FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
-- `FOR SHARE` (quien carga un valor o una regla) y la baja pasan por esta política.
CREATE POLICY periodo_app_cambiar ON periodo_de_tarifa FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));

CREATE POLICY valor_app_leer ON valor_de_tarifa FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY valor_app_alta ON valor_de_tarifa FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));

CREATE POLICY regla_app_leer ON regla_de_tarifa FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY regla_app_alta ON regla_de_tarifa FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));

CREATE POLICY feriado_app_leer ON feriado FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY feriado_app_alta ON feriado FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY feriado_app_cambiar ON feriado FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
