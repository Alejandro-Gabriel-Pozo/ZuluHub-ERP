-- 0218_presupuestos: el PRESUPUESTO que se le emite a un cliente empresa ANTES de facturar (Organismos, P1; plan aceptado por Padre; DEC-VEN-113 y DEC-VEN-114, confirmadas por el dueño el 22/12/2026).
-- Solo INFORMA: no asienta, no suma saldo, no consume límite y no reserva nada. Esta migración no toca ninguna tabla existente: son cuatro tablas nuevas y sus disparadores. No mueve plata.
--
-- Modelo (aceptado por Padre el 22/12/2026): el encabezado lleva lo que sale impreso (título, subtítulo, destinatario, período del servicio); las SECCIONES agrupan renglones con título y descripción; cada renglón
-- dice DE DÓNDE salió su precio (LIBRE, CARTA o TARIFA; DEC-VEN-115 y DEC-VEN-116) y guarda la FOTO del precio, la descripción y la alícuota: nada se vuelve a cotizar.
--
-- Reglas de esta migración (las mismas de 0001 a 0213):
--  * Su reversión es un script aparte, revisado: `migraciones/reversiones/0218_revertir_presupuestos.sql`. FRENA (55000) si alguna de las tablas tiene filas.
--  * Ninguna función SECURITY DEFINER. Toda función fija `search_path = pg_catalog, public, pg_temp` y califica sus tablas con `public.`.
--  * Nadie recibe DELETE ni TRUNCATE; los disparadores los frenan aun al dueño de la base. INSERT y UPDATE por columna. RLS activa y FORZADA; una política por comando. Solo la aplicación.
--  * Toda única de una tabla con `empresa_id` lo incluye y toda clave foránea entre tablas de empresa es COMPUESTA.
--  * La persona que actúa es la del contexto firmado (`app_persona_id()`). La auditoría la escribe el caso de uso en la misma transacción (P2).
--  * El dinero es `numeric(18,2)` en pesos (`ARS`), nunca un decimal flotante; `id` con `uuidv7()`.
--  * DEPENDE de 0001, 0009 (formas del renglón fiscal), 0025 (`texto_de_catalogo_valido`, la lista de permitidos de los textos) y 0034 (`parte`); se comprueba al empezar.
--
-- Decisiones de diseño (probadas por `test/integracion/presupuestos-migracion.test.ts`):
--  P1. El número es correlativo POR EMPRESA: `contador_de_presupuesto` sube de a uno en la misma transacción que da de alta (la fila del contador se bloquea: dos altas a la vez se turnan). Un alta
--      que falla no consume número.
--  P2. `id` lo manda la aplicación: es la idempotencia del alta. `huella` dice qué se pidió.
--  P3. Editar un BORRADOR no borra renglones: sube `revision` y escribe los renglones de la revisión nueva; los de las anteriores quedan. Enviado, no se edita: se hace otro que `reemplaza_a` a este.
--  P4. Estados: BORRADOR -> ENVIADO -> ACEPTADO | RECHAZADO; ANULADO desde BORRADOR, ENVIADO o ACEPTADO, con motivo. VENCIDO no se guarda: se deriva de `validez_hasta`. RECHAZADO y ANULADO son finales.
--  P5. Todo cambio sube `version` en uno (control de concurrencia optimista).
--  P7. Secciones y renglones son de una revisión; un renglón cuelga de una sección de SU revisión. El subtotal de una sección es la suma de sus renglones (no se guarda).
--  P6. DIFERIDO AL COMMIT: el total del encabezado es la suma de los renglones de la revisión vigente, que tiene entre 1 y 200; no hay renglones de una revisión que el encabezado no alcanzó.

DO $$
BEGIN
  IF to_regclass('public.parte') IS NULL OR to_regclass('public.comprobante_linea') IS NULL
     OR to_regprocedure('pg_catalog.uuidv7()') IS NULL OR to_regprocedure('public.solo_insercion()') IS NULL
     OR to_regprocedure('public.sin_borrado()') IS NULL OR to_regprocedure('public.app_empresa_id()') IS NULL
     OR to_regclass('public.precio_de_venta') IS NULL OR to_regclass('public.tarifa') IS NULL OR to_regclass('public.categoria_de_recurso') IS NULL
     OR to_regprocedure('public.app_persona_id()') IS NULL OR to_regprocedure('public.empresa_operable(uuid)') IS NULL THEN
    RAISE EXCEPTION '0218 necesita 0001, 0009, 0025, 0034, 0168 y 0191 aplicadas antes y Postgres 18 (uuidv7)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.presupuesto') IS NOT NULL OR to_regclass('public.presupuesto_renglon') IS NOT NULL OR to_regclass('public.presupuesto_seccion') IS NOT NULL OR to_regclass('public.contador_de_presupuesto') IS NOT NULL THEN
    RAISE EXCEPTION 'los presupuestos nacen en 0218: alguna de sus tablas ya existe (alguien la creó a mano); hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

-- ---------------------------------------------------------------------------------------------
-- El contador de números, uno por empresa
-- ---------------------------------------------------------------------------------------------
CREATE TABLE contador_de_presupuesto (
  empresa_id     uuid NOT NULL,
  ultimo         integer NOT NULL DEFAULT 0,
  creado_en      timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT contador_de_presupuesto_pkey PRIMARY KEY (empresa_id),
  CONSTRAINT contador_de_presupuesto_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT contador_de_presupuesto_ultimo_ck CHECK (ultimo BETWEEN 0 AND 999999999)
);

CREATE FUNCTION contador_de_presupuesto_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.ultimo <> 0 THEN
      RAISE EXCEPTION 'el contador de presupuestos nace en cero' USING ERRCODE = '23514', CONSTRAINT = 'contador_de_presupuesto_nace_en_cero';
    END IF;
  ELSE
    IF NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.creado_en IS DISTINCT FROM OLD.creado_en OR NEW.ultimo <> OLD.ultimo + 1 THEN
      RAISE EXCEPTION 'el contador de presupuestos solo sube de a uno' USING ERRCODE = '23514', CONSTRAINT = 'contador_de_presupuesto_sube_de_a_uno';
    END IF;
    NEW.actualizado_en := now();
  END IF;
  RETURN NEW;
END
$$;

-- ---------------------------------------------------------------------------------------------
-- El encabezado
-- ---------------------------------------------------------------------------------------------
CREATE TABLE presupuesto (
  id               uuid NOT NULL DEFAULT uuidv7(),   -- lo manda la app: es la idempotencia del alta
  empresa_id       uuid NOT NULL,
  sucursal_id      uuid NOT NULL,
  numero           integer NOT NULL,
  parte_id         uuid NOT NULL,
  modo_de_precio   text NOT NULL,
  moneda           char(3) NOT NULL DEFAULT 'ARS',
  total            numeric(18,2) NOT NULL,
  validez_hasta    date NOT NULL,                    -- el último día que vale (calendario de Argentina)
  titulo           text NOT NULL,                    -- lo que encabeza la hoja impresa
  subtitulo        text,
  destinatario     text,                             -- a quién va dirigido («Personal de la subsecretaría»), además del cliente
  servicio_desde   date,
  servicio_hasta   date,
  estado           text NOT NULL DEFAULT 'BORRADOR',
  revision         integer NOT NULL DEFAULT 1,
  version          integer NOT NULL DEFAULT 1,
  huella           text NOT NULL,
  reemplaza_a      uuid,                             -- el presupuesto ya enviado que este corrige
  creado_por       uuid NOT NULL,
  dado_de_alta_en  timestamptz NOT NULL,             -- el `ahora` de la aplicación, no now()
  enviado_por      uuid,
  enviado_en       timestamptz,
  respondido_por   uuid,
  respondido_en    timestamptz,
  motivo_de_rechazo text,
  anulado_por      uuid,
  anulado_en       timestamptz,
  motivo_de_anulacion text,
  creado_en        timestamptz NOT NULL DEFAULT now(),
  actualizado_en   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT presupuesto_pkey PRIMARY KEY (id),
  CONSTRAINT presupuesto_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT presupuesto_id_empresa_sucursal_uk UNIQUE (id, empresa_id, sucursal_id),
  CONSTRAINT presupuesto_numero_uk UNIQUE (empresa_id, numero),
  CONSTRAINT presupuesto_reemplaza_uk UNIQUE (empresa_id, reemplaza_a),
  CONSTRAINT presupuesto_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT presupuesto_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES sucursal (id, empresa_id),
  CONSTRAINT presupuesto_parte_fkey FOREIGN KEY (parte_id, empresa_id) REFERENCES parte (id, empresa_id),
  CONSTRAINT presupuesto_reemplaza_fkey FOREIGN KEY (reemplaza_a, empresa_id) REFERENCES presupuesto (id, empresa_id),
  CONSTRAINT presupuesto_creado_por_fkey FOREIGN KEY (creado_por) REFERENCES persona (id),
  CONSTRAINT presupuesto_enviado_por_fkey FOREIGN KEY (enviado_por) REFERENCES persona (id),
  CONSTRAINT presupuesto_respondido_por_fkey FOREIGN KEY (respondido_por) REFERENCES persona (id),
  CONSTRAINT presupuesto_anulado_por_fkey FOREIGN KEY (anulado_por) REFERENCES persona (id),
  CONSTRAINT presupuesto_numero_ck CHECK (numero BETWEEN 1 AND 999999999),
  CONSTRAINT presupuesto_modo_ck CHECK (modo_de_precio IN ('IVA_INCLUIDO', 'IVA_DISCRIMINADO')),
  CONSTRAINT presupuesto_moneda_ck CHECK (moneda = 'ARS'),
  CONSTRAINT presupuesto_total_ck CHECK (total > 0 AND total <= 9999999999999.99),
  CONSTRAINT presupuesto_estado_ck CHECK (estado IN ('BORRADOR', 'ENVIADO', 'ACEPTADO', 'RECHAZADO', 'ANULADO')),
  CONSTRAINT presupuesto_revision_ck CHECK (revision BETWEEN 1 AND 1000),
  CONSTRAINT presupuesto_version_ck CHECK (version >= 1),
  CONSTRAINT presupuesto_titulo_ck CHECK (texto_de_catalogo_valido(titulo, 200)),
  CONSTRAINT presupuesto_subtitulo_ck CHECK (subtitulo IS NULL OR texto_de_catalogo_valido(subtitulo, 200)),
  CONSTRAINT presupuesto_destinatario_ck CHECK (destinatario IS NULL OR texto_de_catalogo_valido(destinatario, 200)),
  CONSTRAINT presupuesto_servicio_ck CHECK ((servicio_desde IS NULL) = (servicio_hasta IS NULL) AND (servicio_desde IS NULL OR servicio_desde <= servicio_hasta)),
  CONSTRAINT presupuesto_huella_ck CHECK (huella ~ '^[0-9a-f]{64}$'),
  CONSTRAINT presupuesto_motivo_de_rechazo_ck CHECK (motivo_de_rechazo IS NULL OR texto_de_catalogo_valido(motivo_de_rechazo, 200)),
  CONSTRAINT presupuesto_motivo_de_anulacion_ck CHECK (motivo_de_anulacion IS NULL OR texto_de_catalogo_valido(motivo_de_anulacion, 200)),
  -- Cada marca existe exactamente cuando el estado la implica: una respuesta o un envío no se pierden al anular.
  CONSTRAINT presupuesto_envio_ck CHECK (
    (enviado_en IS NULL) = (enviado_por IS NULL)
    AND (estado NOT IN ('ENVIADO', 'ACEPTADO', 'RECHAZADO') OR enviado_en IS NOT NULL)
    AND (estado <> 'BORRADOR' OR enviado_en IS NULL)
  ),
  CONSTRAINT presupuesto_respuesta_ck CHECK (
    (respondido_en IS NULL) = (respondido_por IS NULL)
    AND (estado NOT IN ('ACEPTADO', 'RECHAZADO') OR respondido_en IS NOT NULL)
    AND (estado NOT IN ('BORRADOR', 'ENVIADO') OR respondido_en IS NULL)
    AND (motivo_de_rechazo IS NULL OR estado = 'RECHAZADO')
  ),
  CONSTRAINT presupuesto_anulacion_ck CHECK (
    (estado = 'ANULADO') = (anulado_en IS NOT NULL)
    AND (anulado_en IS NULL) = (anulado_por IS NULL)
    AND (anulado_en IS NULL) = (motivo_de_anulacion IS NULL)
  )
);
CREATE INDEX presupuesto_por_parte_idx ON presupuesto (empresa_id, parte_id);

-- ---------------------------------------------------------------------------------------------
-- Las secciones: solo inserción; cada revisión tiene las suyas
-- ---------------------------------------------------------------------------------------------
CREATE TABLE presupuesto_seccion (
  id              uuid NOT NULL DEFAULT uuidv7(),
  empresa_id      uuid NOT NULL,
  presupuesto_id  uuid NOT NULL,
  revision        integer NOT NULL,
  posicion        smallint NOT NULL,
  titulo          text NOT NULL,
  descripcion     text,
  creado_en       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT presupuesto_seccion_pkey PRIMARY KEY (id),
  CONSTRAINT presupuesto_seccion_posicion_uk UNIQUE (empresa_id, presupuesto_id, revision, posicion),
  CONSTRAINT presupuesto_seccion_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT presupuesto_seccion_presupuesto_fkey FOREIGN KEY (presupuesto_id, empresa_id) REFERENCES presupuesto (id, empresa_id),
  CONSTRAINT presupuesto_seccion_revision_ck CHECK (revision BETWEEN 1 AND 1000),
  CONSTRAINT presupuesto_seccion_posicion_ck CHECK (posicion BETWEEN 1 AND 50),
  CONSTRAINT presupuesto_seccion_titulo_ck CHECK (texto_de_catalogo_valido(titulo, 200)),
  CONSTRAINT presupuesto_seccion_descripcion_ck CHECK (descripcion IS NULL OR texto_de_catalogo_valido(descripcion, 500))
);

-- ---------------------------------------------------------------------------------------------
-- Los renglones: solo inserción; cada revisión tiene los suyos (formas iguales a `comprobante_linea`)
-- ---------------------------------------------------------------------------------------------
CREATE TABLE presupuesto_renglon (
  id              uuid NOT NULL DEFAULT uuidv7(),
  empresa_id      uuid NOT NULL,
  sucursal_id     uuid NOT NULL,                     -- la del presupuesto: ata la tarifa y el tipo de habitación a la misma sucursal
  presupuesto_id  uuid NOT NULL,
  revision        integer NOT NULL,
  posicion        smallint NOT NULL,
  seccion_posicion smallint NOT NULL,
  fecha           date,                              -- el día del servicio, si la línea es de un día
  origen          text NOT NULL,                     -- de dónde salió el precio: LIBRE, CARTA o TARIFA
  producto_id     uuid,                              -- CARTA: el producto; TARIFA: el concepto (da la alícuota: la tarifa no la trae)
  precio_id       uuid,                              -- CARTA: el precio vigente que se copió
  opcion_ids      uuid[],                            -- CARTA: las opciones elegidas
  tarifa_id       uuid,                              -- TARIFA: con qué se cotizó
  categoria_id    uuid,                              -- TARIFA: el tipo de habitación
  entrada         date,
  salida          date,
  adultos         smallint,
  menores         smallint,
  descripcion     text NOT NULL,
  cantidad        numeric(18,4) NOT NULL,
  precio_unitario numeric(18,6) NOT NULL,
  descuento       numeric(7,4),
  alicuota        text,
  unidad          text,
  codigo          text,
  importe         numeric(18,2) NOT NULL,            -- final (con IVA), prorrateado: los de una revisión suman el total
  creado_en       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT presupuesto_renglon_pkey PRIMARY KEY (id),
  CONSTRAINT presupuesto_renglon_posicion_uk UNIQUE (empresa_id, presupuesto_id, revision, posicion),
  CONSTRAINT presupuesto_renglon_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT presupuesto_renglon_presupuesto_fkey FOREIGN KEY (presupuesto_id, empresa_id, sucursal_id) REFERENCES presupuesto (id, empresa_id, sucursal_id),
  CONSTRAINT presupuesto_renglon_seccion_fkey FOREIGN KEY (empresa_id, presupuesto_id, revision, seccion_posicion)
    REFERENCES presupuesto_seccion (empresa_id, presupuesto_id, revision, posicion),
  CONSTRAINT presupuesto_renglon_producto_fkey FOREIGN KEY (producto_id, empresa_id) REFERENCES producto (id, empresa_id),
  CONSTRAINT presupuesto_renglon_precio_fkey FOREIGN KEY (precio_id, empresa_id) REFERENCES precio_de_venta (id, empresa_id),
  CONSTRAINT presupuesto_renglon_tarifa_fkey FOREIGN KEY (tarifa_id, empresa_id, sucursal_id) REFERENCES tarifa (id, empresa_id, sucursal_id),
  CONSTRAINT presupuesto_renglon_categoria_fkey FOREIGN KEY (categoria_id, empresa_id, sucursal_id) REFERENCES categoria_de_recurso (id, empresa_id, sucursal_id),
  CONSTRAINT presupuesto_renglon_origen_ck CHECK (COALESCE(
    (origen = 'LIBRE' AND producto_id IS NULL AND precio_id IS NULL AND opcion_ids IS NULL AND tarifa_id IS NULL AND categoria_id IS NULL
       AND entrada IS NULL AND salida IS NULL AND adultos IS NULL AND menores IS NULL)
    OR (origen = 'CARTA' AND producto_id IS NOT NULL AND precio_id IS NOT NULL AND tarifa_id IS NULL AND categoria_id IS NULL
       AND entrada IS NULL AND salida IS NULL AND adultos IS NULL AND menores IS NULL AND (opcion_ids IS NULL OR cardinality(opcion_ids) <= 50))
    OR (origen = 'TARIFA' AND producto_id IS NOT NULL AND tarifa_id IS NOT NULL AND categoria_id IS NOT NULL AND precio_id IS NULL AND opcion_ids IS NULL
       AND entrada IS NOT NULL AND salida IS NOT NULL AND salida > entrada AND adultos BETWEEN 1 AND 50 AND menores BETWEEN 0 AND 50), false)),
  CONSTRAINT presupuesto_renglon_revision_ck CHECK (revision BETWEEN 1 AND 1000),
  CONSTRAINT presupuesto_renglon_posicion_ck CHECK (posicion BETWEEN 1 AND 200),
  CONSTRAINT presupuesto_renglon_descripcion_ck CHECK (texto_de_catalogo_valido(descripcion, 200)),
  CONSTRAINT presupuesto_renglon_cantidad_ck CHECK (cantidad > 0 AND cantidad < 100000000000000),
  CONSTRAINT presupuesto_renglon_precio_ck CHECK (precio_unitario >= 0 AND precio_unitario < 1000000000000),
  CONSTRAINT presupuesto_renglon_descuento_ck CHECK (descuento IS NULL OR descuento BETWEEN 0 AND 100),
  CONSTRAINT presupuesto_renglon_alicuota_ck CHECK (alicuota IS NULL OR alicuota IN ('0', '2.5', '5', '10.5', '21', '27', 'EXENTO', 'NO_GRAVADO')),
  CONSTRAINT presupuesto_renglon_unidad_ck CHECK (unidad IS NULL OR unidad ~ '^[A-Za-z0-9]{1,8}$'),
  CONSTRAINT presupuesto_renglon_codigo_ck CHECK (codigo IS NULL OR codigo ~ '^[A-Za-z0-9._-]{1,40}$'),
  CONSTRAINT presupuesto_renglon_importe_ck CHECK (importe >= 0 AND importe <= 9999999999999.99)
);

-- ---------------------------------------------------------------------------------------------
-- Disparadores
-- ---------------------------------------------------------------------------------------------
-- El alta: nace BORRADOR en la revisión 1, la carga la persona del contexto, el cliente es de la empresa y el número es el del contador (ya subido en esta transacción).
CREATE FUNCTION presupuesto_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_ultimo integer;
  v_mayor integer;
  v_reemplazado text;
BEGIN
  IF NEW.estado <> 'BORRADOR' OR NEW.revision <> 1 OR NEW.version <> 1 THEN
    RAISE EXCEPTION 'un presupuesto nace en borrador, en la revisión 1' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_nace_borrador';
  END IF;
  IF NEW.creado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el presupuesto lo carga la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_persona_del_contexto';
  END IF;
  -- El rol queda tomado hasta el final: desactivar al cliente a la vez espera.
  PERFORM 1 FROM public.parte_rol r WHERE r.empresa_id = NEW.empresa_id AND r.parte_id = NEW.parte_id AND r.rol = 'CUSTOMER' AND r.activo FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'un presupuesto se le hace a un cliente de la empresa' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_cliente';
  END IF;
  SELECT c.ultimo INTO v_ultimo FROM public.contador_de_presupuesto c WHERE c.empresa_id = NEW.empresa_id;
  SELECT COALESCE(max(p.numero), 0) INTO v_mayor FROM public.presupuesto p WHERE p.empresa_id = NEW.empresa_id;
  IF v_ultimo IS NULL OR NEW.numero <> v_ultimo OR NEW.numero <> v_mayor + 1 THEN
    RAISE EXCEPTION 'el número del presupuesto es el contador de la empresa y el siguiente al último usado' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_numero_correlativo';
  END IF;
  IF NEW.reemplaza_a IS NOT NULL THEN
    SELECT p.estado INTO v_reemplazado FROM public.presupuesto p WHERE p.id = NEW.reemplaza_a AND p.empresa_id = NEW.empresa_id FOR UPDATE;
    IF v_reemplazado IS DISTINCT FROM 'ANULADO' THEN
      RAISE EXCEPTION 'el presupuesto reemplazado se anula en la misma transacción, antes' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_reemplaza_anulado';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

-- Los cambios: transiciones permitidas, lo que no se toca y la versión optimista.
CREATE FUNCTION presupuesto_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.numero IS DISTINCT FROM OLD.numero OR NEW.huella IS DISTINCT FROM OLD.huella OR NEW.reemplaza_a IS DISTINCT FROM OLD.reemplaza_a
     OR NEW.creado_por IS DISTINCT FROM OLD.creado_por OR NEW.dado_de_alta_en IS DISTINCT FROM OLD.dado_de_alta_en OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'la identidad de un presupuesto no cambia' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_identidad_inmutable';
  END IF;
  IF NEW.version <> OLD.version + 1 THEN
    RAISE EXCEPTION 'cada cambio sube la versión en uno' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_version_correlativa';
  END IF;
  IF OLD.estado IN ('RECHAZADO', 'ANULADO') THEN
    RAISE EXCEPTION 'un presupuesto rechazado o anulado no cambia' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_final';
  END IF;
  IF NEW.estado = OLD.estado THEN
    -- Editar el contenido: solo en BORRADOR, y siempre con una revisión nueva.
    IF OLD.estado <> 'BORRADOR' THEN
      RAISE EXCEPTION 'un presupuesto enviado no se edita: se hace otro que lo reemplace' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_solo_borrador_se_edita';
    END IF;
    IF NEW.revision <> OLD.revision + 1 THEN
      RAISE EXCEPTION 'editar sube la revisión en uno' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_revision_correlativa';
    END IF;
    PERFORM 1 FROM public.parte_rol r WHERE r.empresa_id = NEW.empresa_id AND r.parte_id = NEW.parte_id AND r.rol = 'CUSTOMER' AND r.activo FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'un presupuesto se le hace a un cliente de la empresa' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_cliente';
    END IF;
  ELSE
    IF NOT (
      (OLD.estado = 'BORRADOR' AND NEW.estado IN ('ENVIADO', 'ANULADO'))
      OR (OLD.estado = 'ENVIADO' AND NEW.estado IN ('ACEPTADO', 'RECHAZADO', 'ANULADO'))
      OR (OLD.estado = 'ACEPTADO' AND NEW.estado = 'ANULADO')
    ) THEN
      RAISE EXCEPTION 'transición de estado no permitida' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_transicion';
    END IF;
    IF NEW.parte_id IS DISTINCT FROM OLD.parte_id OR NEW.modo_de_precio IS DISTINCT FROM OLD.modo_de_precio OR NEW.total IS DISTINCT FROM OLD.total
       OR NEW.validez_hasta IS DISTINCT FROM OLD.validez_hasta OR NEW.revision IS DISTINCT FROM OLD.revision
       OR NEW.titulo IS DISTINCT FROM OLD.titulo OR NEW.subtitulo IS DISTINCT FROM OLD.subtitulo OR NEW.destinatario IS DISTINCT FROM OLD.destinatario
       OR NEW.servicio_desde IS DISTINCT FROM OLD.servicio_desde OR NEW.servicio_hasta IS DISTINCT FROM OLD.servicio_hasta THEN
      RAISE EXCEPTION 'cambiar de estado no cambia el contenido' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_estado_sin_contenido';
    END IF;
    IF (NEW.estado = 'ENVIADO' AND NEW.enviado_por IS DISTINCT FROM public.app_persona_id())
       OR (NEW.estado IN ('ACEPTADO', 'RECHAZADO') AND NEW.respondido_por IS DISTINCT FROM public.app_persona_id())
       OR (NEW.estado = 'ANULADO' AND NEW.anulado_por IS DISTINCT FROM public.app_persona_id()) THEN
      RAISE EXCEPTION 'la marca es de la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_marca_de_persona';
    END IF;
    -- Las marcas de etapas anteriores no se reescriben.
    IF (OLD.enviado_en IS NOT NULL AND (NEW.enviado_en IS DISTINCT FROM OLD.enviado_en OR NEW.enviado_por IS DISTINCT FROM OLD.enviado_por))
       OR (OLD.respondido_en IS NOT NULL AND (NEW.respondido_en IS DISTINCT FROM OLD.respondido_en OR NEW.respondido_por IS DISTINCT FROM OLD.respondido_por)) THEN
      RAISE EXCEPTION 'un envío o una respuesta ya registrados no se reescriben' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_marca_inmutable';
    END IF;
  END IF;
  NEW.actualizado_en := now();
  RETURN NEW;
END
$$;

-- Una sección o un renglón se escriben solo en la revisión vigente de un borrador. El encabezado se toma FOR SHARE: enviarlo a la vez espera, y después se ve.
CREATE FUNCTION presupuesto_seccion_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_estado text;
  v_revision integer;
BEGIN
  SELECT p.estado, p.revision INTO v_estado, v_revision FROM public.presupuesto p WHERE p.id = NEW.presupuesto_id AND p.empresa_id = NEW.empresa_id FOR SHARE;
  IF v_estado IS DISTINCT FROM 'BORRADOR' OR NEW.revision IS DISTINCT FROM v_revision THEN
    RAISE EXCEPTION 'una sección es de la revisión vigente de un borrador' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_seccion_de_borrador';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION presupuesto_renglon_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_estado text;
  v_revision integer;
BEGIN
  SELECT p.estado, p.revision INTO v_estado, v_revision FROM public.presupuesto p WHERE p.id = NEW.presupuesto_id AND p.empresa_id = NEW.empresa_id FOR SHARE;
  IF v_estado IS DISTINCT FROM 'BORRADOR' OR NEW.revision IS DISTINCT FROM v_revision THEN
    RAISE EXCEPTION 'un renglón es de la revisión vigente de un borrador' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_renglon_de_borrador';
  END IF;
  IF NEW.precio_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.precio_de_venta v WHERE v.id = NEW.precio_id AND v.empresa_id = NEW.empresa_id AND v.producto_id = NEW.producto_id
      AND (v.sucursal_id IS NULL OR v.sucursal_id = NEW.sucursal_id)
  ) THEN
    RAISE EXCEPTION 'el precio copiado es del producto y de la sucursal del renglón' USING ERRCODE = '23514', CONSTRAINT = 'presupuesto_renglon_precio_del_producto';
  END IF;
  RETURN NEW;
END
$$;

-- P6 (diferido al COMMIT): el total y la suma de los renglones vigentes no se contradicen. Se verifica desde las DOS tablas y se lee la fila de ahora.
CREATE FUNCTION presupuesto_verificar_total() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_presupuesto uuid;
  v_actual public.presupuesto%ROWTYPE;
  v_cuantos integer;
  v_suma numeric(18,2);
BEGIN
  IF TG_TABLE_NAME = 'presupuesto' THEN
    v_presupuesto := NEW.id;
  ELSE
    v_presupuesto := NEW.presupuesto_id;
  END IF;
  SELECT * INTO v_actual FROM public.presupuesto WHERE id = v_presupuesto AND empresa_id = NEW.empresa_id;
  SELECT count(*), COALESCE(sum(r.importe), 0) INTO v_cuantos, v_suma
    FROM public.presupuesto_renglon r
   WHERE r.presupuesto_id = v_presupuesto AND r.empresa_id = NEW.empresa_id AND r.revision = v_actual.revision;
  IF v_cuantos < 1 OR v_suma <> v_actual.total THEN
    RAISE EXCEPTION 'el total del presupuesto es la suma de los renglones de su revisión vigente (al menos uno)' USING ERRCODE = '23514', CONSTRAINT = TG_NAME;
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER contador_de_presupuesto_validar BEFORE INSERT OR UPDATE ON contador_de_presupuesto FOR EACH ROW EXECUTE FUNCTION contador_de_presupuesto_validar();
CREATE TRIGGER contador_de_presupuesto_sin_borrado BEFORE DELETE ON contador_de_presupuesto FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER contador_de_presupuesto_sin_truncate BEFORE TRUNCATE ON contador_de_presupuesto FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER presupuesto_alta BEFORE INSERT ON presupuesto FOR EACH ROW EXECUTE FUNCTION presupuesto_validar_alta();
CREATE TRIGGER presupuesto_cambio BEFORE UPDATE ON presupuesto FOR EACH ROW EXECUTE FUNCTION presupuesto_validar_cambio();
CREATE TRIGGER presupuesto_sin_borrado BEFORE DELETE ON presupuesto FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER presupuesto_sin_truncate BEFORE TRUNCATE ON presupuesto FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER presupuesto_seccion_alta BEFORE INSERT ON presupuesto_seccion FOR EACH ROW EXECUTE FUNCTION presupuesto_seccion_validar_alta();
CREATE TRIGGER presupuesto_seccion_solo_insercion BEFORE UPDATE ON presupuesto_seccion FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER presupuesto_seccion_sin_borrado BEFORE DELETE ON presupuesto_seccion FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER presupuesto_seccion_sin_truncate BEFORE TRUNCATE ON presupuesto_seccion FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER presupuesto_renglon_alta BEFORE INSERT ON presupuesto_renglon FOR EACH ROW EXECUTE FUNCTION presupuesto_renglon_validar_alta();
CREATE TRIGGER presupuesto_renglon_solo_insercion BEFORE UPDATE ON presupuesto_renglon FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER presupuesto_renglon_sin_borrado BEFORE DELETE ON presupuesto_renglon FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER presupuesto_renglon_sin_truncate BEFORE TRUNCATE ON presupuesto_renglon FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE CONSTRAINT TRIGGER presupuesto_total_coherente AFTER INSERT OR UPDATE ON presupuesto
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION presupuesto_verificar_total();
CREATE CONSTRAINT TRIGGER presupuesto_renglon_total_coherente AFTER INSERT ON presupuesto_renglon
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION presupuesto_verificar_total();

-- ---------------------------------------------------------------------------------------------
-- Privilegios: por columna, y nadie recibe DELETE. Solo la aplicación.
-- ---------------------------------------------------------------------------------------------
REVOKE ALL ON contador_de_presupuesto, presupuesto, presupuesto_seccion, presupuesto_renglon FROM PUBLIC;
GRANT SELECT ON contador_de_presupuesto, presupuesto, presupuesto_seccion, presupuesto_renglon TO pedernal_app;
GRANT INSERT (empresa_id, ultimo) ON contador_de_presupuesto TO pedernal_app;
GRANT UPDATE (ultimo) ON contador_de_presupuesto TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, numero, parte_id, modo_de_precio, total, validez_hasta, titulo, subtitulo, destinatario, servicio_desde, servicio_hasta, huella, reemplaza_a, creado_por, dado_de_alta_en) ON presupuesto TO pedernal_app;
GRANT UPDATE (parte_id, modo_de_precio, total, validez_hasta, titulo, subtitulo, destinatario, servicio_desde, servicio_hasta, estado, revision, version, enviado_por, enviado_en, respondido_por, respondido_en, motivo_de_rechazo,
              anulado_por, anulado_en, motivo_de_anulacion) ON presupuesto TO pedernal_app;
GRANT INSERT (empresa_id, presupuesto_id, revision, posicion, titulo, descripcion) ON presupuesto_seccion TO pedernal_app;
GRANT INSERT (empresa_id, sucursal_id, presupuesto_id, revision, posicion, seccion_posicion, fecha, origen, producto_id, precio_id, opcion_ids, tarifa_id, categoria_id, entrada, salida, adultos, menores, descripcion, cantidad, precio_unitario, descuento, alicuota, unidad, codigo, importe) ON presupuesto_renglon TO pedernal_app;

-- ---------------------------------------------------------------------------------------------
-- Aislamiento: RLS activa y forzada, una política por comando
-- ---------------------------------------------------------------------------------------------
ALTER TABLE contador_de_presupuesto ENABLE ROW LEVEL SECURITY;
ALTER TABLE contador_de_presupuesto FORCE ROW LEVEL SECURITY;
ALTER TABLE presupuesto ENABLE ROW LEVEL SECURITY;
ALTER TABLE presupuesto FORCE ROW LEVEL SECURITY;
ALTER TABLE presupuesto_seccion ENABLE ROW LEVEL SECURITY;
ALTER TABLE presupuesto_seccion FORCE ROW LEVEL SECURITY;
ALTER TABLE presupuesto_renglon ENABLE ROW LEVEL SECURITY;
ALTER TABLE presupuesto_renglon FORCE ROW LEVEL SECURITY;

CREATE POLICY contador_de_presupuesto_app_leer ON contador_de_presupuesto FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY contador_de_presupuesto_app_alta ON contador_de_presupuesto FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY contador_de_presupuesto_app_cambiar ON contador_de_presupuesto FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY presupuesto_app_leer ON presupuesto FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY presupuesto_app_alta ON presupuesto FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY presupuesto_app_cambiar ON presupuesto FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY presupuesto_seccion_app_leer ON presupuesto_seccion FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY presupuesto_seccion_app_alta ON presupuesto_seccion FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY presupuesto_renglon_app_leer ON presupuesto_renglon FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY presupuesto_renglon_app_alta ON presupuesto_renglon FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
