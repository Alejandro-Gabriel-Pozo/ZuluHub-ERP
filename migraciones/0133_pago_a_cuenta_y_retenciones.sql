-- 0133_pago_a_cuenta_y_retenciones: el PAGO A CUENTA de un proveedor, el ANTICIPO y las RETENCIONES practicadas al pagar (Compras, tramo CP-2a; diseño PR-CP-2, decisiones del dueño del 04/12/2026).
-- Un pago a cuenta cancela deuda del proveedor en el libro de saldos (`A_PAGAR`): imputa contra una o varias facturas (o gastos) y lo que sobra queda como saldo a favor; un anticipo es un pago SIN factura (un saldo a favor
-- que una persona aplica después). Las retenciones se cargan a mano al pagar: cancelan deuda igual que lo transferido, pero no mueven caja ni banco. NO hay tablas de saldo nuevas: el saldo es el del libro (0092).
--
-- ADITIVA: crea cuatro tablas nuevas, sus funciones y disparadores, y los privilegios mínimos del rol de la aplicación (leer y agregar). No cambia ninguna tabla ni dato existentes: el código de antes la ignora.
-- Reglas (las de 0103, 0129 y 0132):
--  * SOLO INSERCIÓN (`solo_insercion`, sin TRUNCATE) en las cuatro: anular es una fila ESPEJO nueva (`anula_a`, única, con motivo); corregir los datos de un certificado es una versión nueva (`dato_de_retencion`).
--    El rol de la aplicación solo recibe SELECT e INSERT por columna.
--  * `pago_a_proveedor`: el importe es LO TRANSFERIDO (> 0, pesos, tope del libro). Un proveedor de la empresa con el rol PROVEEDOR. Fecha de pago civil y no futura (el «hoy» de la zona de la empresa). El espejo es del
--    mismo proveedor, tipo, fecha e importe que su original y no se anula una anulación; una sola vez por original.
--  * `medio_de_pago_a_proveedor`: MISMA forma que `medio_de_un_pago` (0103): 1 a 6 líneas, un medio por línea, importe > 0, y la suma es EXACTAMENTE lo transferido (disparador diferido, al confirmar). Solo la línea en
--    EFECTIVO mueve caja: hay `caja_id` si y solo si hay una línea en efectivo.
--  * `retencion_de_pago`: tipo de una lista cerrada (OTRA exige descripción), importe > 0, datos del certificado opcionales (solo se guardan: el sistema NO calcula), fechas no futuras. `archivo_id` nace CERRADO: sin clave
--    foránea y sin privilegio de INSERT (la etapa 1 no adjunta PDF). Solo entra en la misma transacción que su pago.
--  * `dato_de_retencion`: versiones de solo inserción de los datos del certificado, numeradas 1, 2, 3… sin saltos (dos a la vez chocan en la única `(retencion, numero)`); nunca cambia el tipo ni el importe; no se agrega a
--    una retención anulada ni de un pago anulado. El dato vigente de una retención es el de su última versión y, si no hay, el de su fila original.
--  * Idempotencia: clave única por empresa en el pago y en cada versión de datos, con la huella del pedido; repetir no duplica.
--  * RLS por empresa (leer, y agregar solo con la empresa operable y siendo la persona del contexto).
--  * Reversión aparte y revisada: `migraciones/reversiones/0133_revertir_pago_a_cuenta_y_retenciones.sql` (FRENA si ya hay filas: perderlas sería perder pagos, retenciones y quién las cargó).
-- DEPENDE de 0001, 0027 (`caja`, `fecha_de_negocio`), 0034 (`parte`, `parte_rol`), 0037 (`texto_de_catalogo_valido` viene de 0025) y 0092 (el libro); se comprueba al empezar.

DO $$
BEGIN
  IF to_regclass('public.asiento_de_saldo') IS NULL OR to_regclass('public.medio_de_un_pago') IS NULL OR to_regclass('public.caja') IS NULL OR to_regclass('public.parte_rol') IS NULL THEN
    RAISE EXCEPTION '0133 necesita 0027, 0034, 0092 y 0103 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.pago_a_proveedor') IS NOT NULL OR to_regclass('public.medio_de_pago_a_proveedor') IS NOT NULL
     OR to_regclass('public.retencion_de_pago') IS NOT NULL OR to_regclass('public.dato_de_retencion') IS NOT NULL THEN
    RAISE EXCEPTION 'el pago a cuenta nace en 0133: alguna de sus tablas ya existe (alguien la creó a mano); hay que revisarlas antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

-- =============================================================================================
-- 1. El pago a cuenta (y el anticipo): cabecera
-- =============================================================================================
CREATE TABLE pago_a_proveedor (
  id                  uuid NOT NULL DEFAULT gen_random_uuid(),
  empresa_id          uuid NOT NULL REFERENCES empresa (id),
  proveedor_id        uuid NOT NULL,
  tipo                text NOT NULL CONSTRAINT pago_a_proveedor_tipo_ck CHECK (tipo IN ('PAGO', 'ANTICIPO')),
  fecha_de_pago       date NOT NULL CONSTRAINT pago_a_proveedor_fecha_ck CHECK (isfinite(fecha_de_pago)),
  importe             numeric(18,2) NOT NULL CONSTRAINT pago_a_proveedor_importe_ck CHECK (importe > 0 AND importe <= 999999999.99),
  moneda              char(3) NOT NULL DEFAULT 'ARS' CONSTRAINT pago_a_proveedor_moneda_ck CHECK (moneda = 'ARS'),
  caja_id             uuid,
  motivo_de_caja      text CONSTRAINT pago_a_proveedor_motivo_de_caja_ck CHECK (motivo_de_caja IS NULL OR texto_de_catalogo_valido(motivo_de_caja, 500)),
  clave_idempotencia  text NOT NULL CONSTRAINT pago_a_proveedor_clave_ck CHECK (clave_idempotencia ~ '^[A-Za-z0-9_-]{16,128}$'),
  huella              text NOT NULL CONSTRAINT pago_a_proveedor_huella_ck CHECK (huella ~ '^[0-9a-f]{64}$'),
  anula_a             uuid,
  motivo_de_anulacion text CONSTRAINT pago_a_proveedor_motivo_de_anulacion_ck CHECK (motivo_de_anulacion IS NULL OR texto_de_catalogo_valido(motivo_de_anulacion, 500)),
  registrado_en       timestamptz NOT NULL DEFAULT now(),
  registrado_por      uuid NOT NULL REFERENCES persona (id),
  CONSTRAINT pago_a_proveedor_pkey PRIMARY KEY (id),
  CONSTRAINT pago_a_proveedor_id_empresa_uk UNIQUE (id, empresa_id),
  -- Ancla de la clave foránea del espejo: se anula en el mismo proveedor.
  CONSTRAINT pago_a_proveedor_ancla_uk UNIQUE (id, empresa_id, proveedor_id),
  CONSTRAINT pago_a_proveedor_clave_uk UNIQUE (empresa_id, clave_idempotencia),
  -- El espejo es UNA sola vez (no parcial: con NULL en `anula_a` varios originales conviven).
  CONSTRAINT pago_a_proveedor_anula_uk UNIQUE (empresa_id, anula_a),
  CONSTRAINT pago_a_proveedor_proveedor_fkey FOREIGN KEY (proveedor_id, empresa_id) REFERENCES parte (id, empresa_id),
  -- Diferida: el caso de uso inserta el pago y recién después saca el efectivo de la caja, que dice si no la encuentra («caja no encontrada» y no un error de la base); la clave sigue valiendo al confirmar.
  CONSTRAINT pago_a_proveedor_caja_fkey FOREIGN KEY (caja_id, empresa_id) REFERENCES caja (id, empresa_id) DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT pago_a_proveedor_anula_fkey FOREIGN KEY (anula_a, empresa_id, proveedor_id) REFERENCES pago_a_proveedor (id, empresa_id, proveedor_id),
  -- El espejo lleva su motivo; el original no. Un pago no se anula a sí mismo. La caja y su motivo van juntos y solo en el original.
  CONSTRAINT pago_a_proveedor_espejo_ck CHECK ((anula_a IS NULL) = (motivo_de_anulacion IS NULL) AND anula_a IS DISTINCT FROM id),
  CONSTRAINT pago_a_proveedor_caja_ck CHECK ((caja_id IS NULL) = (motivo_de_caja IS NULL) AND (anula_a IS NULL OR caja_id IS NULL))
);
-- Los pagos de un proveedor, del más reciente al más viejo, y el listado de retenciones por período (fecha del pago).
CREATE INDEX pago_a_proveedor_proveedor_ix ON pago_a_proveedor (empresa_id, proveedor_id, fecha_de_pago, id);
CREATE INDEX pago_a_proveedor_fecha_ix ON pago_a_proveedor (empresa_id, fecha_de_pago, proveedor_id, id);

-- =============================================================================================
-- 2. Los medios con que se transfirió (misma forma que `medio_de_un_pago`, 0103)
-- =============================================================================================
CREATE TABLE medio_de_pago_a_proveedor (
  empresa_id uuid NOT NULL REFERENCES empresa (id),
  pago_id    uuid NOT NULL,
  numero     integer NOT NULL CONSTRAINT medio_de_pago_a_proveedor_numero_ck CHECK (numero BETWEEN 1 AND 6),
  medio      text NOT NULL CONSTRAINT medio_de_pago_a_proveedor_medio_ck CHECK (medio IN ('EFECTIVO', 'TARJETA_DEBITO', 'TARJETA_CREDITO', 'TRANSFERENCIA', 'QR', 'OTRO')),
  importe    numeric(18,2) NOT NULL CONSTRAINT medio_de_pago_a_proveedor_importe_ck CHECK (importe > 0 AND importe < 10000000000000000),
  CONSTRAINT medio_de_pago_a_proveedor_pkey PRIMARY KEY (empresa_id, pago_id, numero),
  CONSTRAINT medio_de_pago_a_proveedor_uno_por_medio_uk UNIQUE (empresa_id, pago_id, medio),
  CONSTRAINT medio_de_pago_a_proveedor_pago_fkey FOREIGN KEY (pago_id, empresa_id) REFERENCES pago_a_proveedor (id, empresa_id)
);

-- =============================================================================================
-- 3. Las retenciones practicadas al pagar
-- =============================================================================================
CREATE TABLE retencion_de_pago (
  id                     uuid NOT NULL DEFAULT gen_random_uuid(),
  empresa_id             uuid NOT NULL REFERENCES empresa (id),
  pago_id                uuid NOT NULL,
  numero                 integer NOT NULL CONSTRAINT retencion_de_pago_numero_ck CHECK (numero BETWEEN 1 AND 100),
  tipo                   text NOT NULL CONSTRAINT retencion_de_pago_tipo_ck CHECK (tipo IN ('GANANCIAS', 'IVA', 'INGRESOS_BRUTOS', 'SUSS', 'OTRA')),
  descripcion            text CONSTRAINT retencion_de_pago_descripcion_ck CHECK (descripcion IS NULL OR texto_de_catalogo_valido(descripcion, 60)),
  importe                numeric(18,2) NOT NULL CONSTRAINT retencion_de_pago_importe_ck CHECK (importe > 0 AND importe <= 999999999.99),
  moneda                 char(3) NOT NULL DEFAULT 'ARS' CONSTRAINT retencion_de_pago_moneda_ck CHECK (moneda = 'ARS'),
  numero_de_certificado  text CONSTRAINT retencion_de_pago_certificado_ck CHECK (numero_de_certificado IS NULL OR texto_de_catalogo_valido(numero_de_certificado, 40)),
  fecha_del_certificado  date CONSTRAINT retencion_de_pago_fecha_ck CHECK (fecha_del_certificado IS NULL OR isfinite(fecha_del_certificado)),
  regimen_o_codigo       text CONSTRAINT retencion_de_pago_regimen_ck CHECK (regimen_o_codigo IS NULL OR texto_de_catalogo_valido(regimen_o_codigo, 80)),
  base                   numeric(18,2) CONSTRAINT retencion_de_pago_base_ck CHECK (base IS NULL OR (base >= 0 AND base <= 999999999.99)),
  alicuota               numeric(5,2) CONSTRAINT retencion_de_pago_alicuota_ck CHECK (alicuota IS NULL OR (alicuota >= 0 AND alicuota <= 100)),
  referencia             text CONSTRAINT retencion_de_pago_referencia_ck CHECK (referencia IS NULL OR texto_de_catalogo_valido(referencia, 120)),
  -- Preparado para el PDF adjunto de una etapa posterior: SIN clave foránea y SIN privilegio de INSERT (la aplicación no lo puede escribir).
  archivo_id             uuid,
  anula_a                uuid,
  motivo_de_anulacion    text CONSTRAINT retencion_de_pago_motivo_de_anulacion_ck CHECK (motivo_de_anulacion IS NULL OR texto_de_catalogo_valido(motivo_de_anulacion, 500)),
  registrado_en          timestamptz NOT NULL DEFAULT now(),
  registrado_por         uuid NOT NULL REFERENCES persona (id),
  CONSTRAINT retencion_de_pago_pkey PRIMARY KEY (id),
  CONSTRAINT retencion_de_pago_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT retencion_de_pago_ancla_uk UNIQUE (id, empresa_id, pago_id),
  -- El número de la retención en su pago; el espejo lleva el mismo (y comparte el pago): `anula_a` distingue la fila original de la suya.
  CONSTRAINT retencion_de_pago_numero_uk UNIQUE NULLS NOT DISTINCT (empresa_id, pago_id, numero, anula_a),
  CONSTRAINT retencion_de_pago_anula_uk UNIQUE (empresa_id, anula_a),
  CONSTRAINT retencion_de_pago_pago_fkey FOREIGN KEY (pago_id, empresa_id) REFERENCES pago_a_proveedor (id, empresa_id),
  CONSTRAINT retencion_de_pago_anula_fkey FOREIGN KEY (anula_a, empresa_id, pago_id) REFERENCES retencion_de_pago (id, empresa_id, pago_id),
  CONSTRAINT retencion_de_pago_espejo_ck CHECK ((anula_a IS NULL) = (motivo_de_anulacion IS NULL) AND anula_a IS DISTINCT FROM id),
  -- OTRA exige su descripción; las demás no la llevan.
  CONSTRAINT retencion_de_pago_otra_ck CHECK ((tipo = 'OTRA') = (descripcion IS NOT NULL))
);
CREATE INDEX retencion_de_pago_pago_ix ON retencion_de_pago (empresa_id, pago_id, numero);

-- =============================================================================================
-- 4. Los datos del certificado: versiones de solo inserción
-- =============================================================================================
CREATE TABLE dato_de_retencion (
  empresa_id            uuid NOT NULL REFERENCES empresa (id),
  retencion_id          uuid NOT NULL,
  numero                integer NOT NULL CONSTRAINT dato_de_retencion_numero_ck CHECK (numero >= 1),
  numero_de_certificado text CONSTRAINT dato_de_retencion_certificado_ck CHECK (numero_de_certificado IS NULL OR texto_de_catalogo_valido(numero_de_certificado, 40)),
  fecha_del_certificado date CONSTRAINT dato_de_retencion_fecha_ck CHECK (fecha_del_certificado IS NULL OR isfinite(fecha_del_certificado)),
  regimen_o_codigo      text CONSTRAINT dato_de_retencion_regimen_ck CHECK (regimen_o_codigo IS NULL OR texto_de_catalogo_valido(regimen_o_codigo, 80)),
  base                  numeric(18,2) CONSTRAINT dato_de_retencion_base_ck CHECK (base IS NULL OR (base >= 0 AND base <= 999999999.99)),
  alicuota              numeric(5,2) CONSTRAINT dato_de_retencion_alicuota_ck CHECK (alicuota IS NULL OR (alicuota >= 0 AND alicuota <= 100)),
  referencia            text CONSTRAINT dato_de_retencion_referencia_ck CHECK (referencia IS NULL OR texto_de_catalogo_valido(referencia, 120)),
  motivo                text CONSTRAINT dato_de_retencion_motivo_ck CHECK (motivo IS NULL OR texto_de_catalogo_valido(motivo, 500)),
  clave_idempotencia    text NOT NULL CONSTRAINT dato_de_retencion_clave_ck CHECK (clave_idempotencia ~ '^[A-Za-z0-9_-]{16,128}$'),
  huella                text NOT NULL CONSTRAINT dato_de_retencion_huella_ck CHECK (huella ~ '^[0-9a-f]{64}$'),
  registrado_en         timestamptz NOT NULL DEFAULT now(),
  registrado_por        uuid NOT NULL REFERENCES persona (id),
  CONSTRAINT dato_de_retencion_pkey PRIMARY KEY (empresa_id, retencion_id, numero),
  CONSTRAINT dato_de_retencion_clave_uk UNIQUE (empresa_id, clave_idempotencia),
  CONSTRAINT dato_de_retencion_retencion_fkey FOREIGN KEY (retencion_id, empresa_id) REFERENCES retencion_de_pago (id, empresa_id)
);

-- =============================================================================================
-- 5. Funciones y disparadores
-- =============================================================================================
-- «Hoy» de la zona de la empresa (corte 00:00): la misma regla que la fecha de negocio del libro (0092).
CREATE FUNCTION pago_a_cuenta_hoy(p_empresa uuid) RETURNS date LANGUAGE sql STABLE
  SET search_path = pg_catalog, public, pg_temp AS
$$
  SELECT public.fecha_de_negocio(now(), e.zona_horaria, TIME '00:00') FROM public.empresa e WHERE e.id = p_empresa
$$;

-- Alta de un pago (BEFORE INSERT): fecha no futura, proveedor con el rol PROVEEDOR (y no anonimizado) y, en el espejo, el original con sus mismos datos.
CREATE FUNCTION pago_a_proveedor_valido() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_estado text;
  v_original record;
BEGIN
  IF NEW.fecha_de_pago > public.pago_a_cuenta_hoy(NEW.empresa_id) THEN
    RAISE EXCEPTION 'la fecha del pago no puede ser futura' USING ERRCODE = '23514', CONSTRAINT = 'pago_a_proveedor_fecha_futura';
  END IF;
  IF NEW.anula_a IS NULL THEN
    SELECT p.estado INTO v_estado FROM public.parte p WHERE p.id = NEW.proveedor_id AND p.empresa_id = NEW.empresa_id;
    IF FOUND THEN
      IF v_estado = 'ANONIMIZADA' THEN
        RAISE EXCEPTION 'una parte anonimizada no admite pagos' USING ERRCODE = '23514', CONSTRAINT = 'pago_a_proveedor_parte_anonimizada';
      END IF;
      IF NOT EXISTS (SELECT 1 FROM public.parte_rol r WHERE r.empresa_id = NEW.empresa_id AND r.parte_id = NEW.proveedor_id AND r.rol = 'PROVEEDOR') THEN
        RAISE EXCEPTION 'el pago es de un proveedor' USING ERRCODE = '23514', CONSTRAINT = 'pago_a_proveedor_no_es_proveedor';
      END IF;
    END IF;                                          -- sin la parte lo rechaza la clave foránea compuesta
  ELSE
    SELECT o.anula_a, o.tipo, o.importe, o.fecha_de_pago INTO v_original
      FROM public.pago_a_proveedor o WHERE o.id = NEW.anula_a AND o.empresa_id = NEW.empresa_id;
    IF FOUND AND (v_original.anula_a IS NOT NULL OR v_original.tipo <> NEW.tipo OR v_original.importe <> NEW.importe OR v_original.fecha_de_pago <> NEW.fecha_de_pago) THEN
      RAISE EXCEPTION 'el espejo tiene que ser el pago original con sus mismos datos, y no se anula una anulación'
        USING ERRCODE = '23514', CONSTRAINT = 'pago_a_proveedor_espejo_invalido';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

-- Los medios: solo de un pago original y de la MISMA transacción que su pago (nadie agrega medios a un pago ya confirmado).
CREATE FUNCTION medio_de_pago_a_proveedor_en_la_transaccion_del_pago() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_ok boolean;
BEGIN
  SELECT p.registrado_en = now() AND p.anula_a IS NULL INTO v_ok
    FROM public.pago_a_proveedor p WHERE p.id = NEW.pago_id AND p.empresa_id = NEW.empresa_id;
  IF v_ok IS NOT TRUE THEN
    RAISE EXCEPTION 'el medio solo entra en la transacción de su pago, y no en un espejo' USING ERRCODE = '23514', CONSTRAINT = 'medio_de_pago_a_proveedor_cabecera_confirmada';
  END IF;
  RETURN NEW;
END
$$;

-- AL CONFIRMAR: todo pago original tiene medios, su suma es EXACTAMENTE lo transferido, y hay caja si y solo si hay una línea en efectivo. Corre desde la cabecera (un pago sin ningún medio no se confirma) y desde cada línea.
CREATE FUNCTION pago_a_proveedor_verificar_medios() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_pago uuid;
  v_importe numeric;
  v_caja uuid;
  v_espejo uuid;
  v_suma numeric;
  v_n integer;
  v_efectivo integer;
BEGIN
  IF TG_TABLE_NAME = 'pago_a_proveedor' THEN
    v_pago := NEW.id;
  ELSE
    v_pago := NEW.pago_id;
  END IF;
  SELECT p.importe, p.caja_id, p.anula_a INTO v_importe, v_caja, v_espejo
    FROM public.pago_a_proveedor p WHERE p.id = v_pago AND p.empresa_id = NEW.empresa_id;
  IF NOT FOUND OR v_espejo IS NOT NULL THEN
    RETURN NULL;                                     -- el espejo no lleva medios (lo impide el disparador de la línea)
  END IF;
  SELECT coalesce(sum(m.importe), 0), count(*), count(*) FILTER (WHERE m.medio = 'EFECTIVO') INTO v_suma, v_n, v_efectivo
    FROM public.medio_de_pago_a_proveedor m WHERE m.pago_id = v_pago AND m.empresa_id = NEW.empresa_id;
  IF v_n = 0 OR v_suma <> v_importe THEN
    RAISE EXCEPTION 'la suma de los medios no es lo transferido por el pago' USING ERRCODE = '23514', CONSTRAINT = 'medio_de_pago_a_proveedor_suma_ck';
  END IF;
  IF (v_efectivo > 0) <> (v_caja IS NOT NULL) THEN
    RAISE EXCEPTION 'el pago tiene caja si y solo si tiene una línea en efectivo' USING ERRCODE = '23514', CONSTRAINT = 'pago_a_proveedor_caja_coherente_ck';
  END IF;
  RETURN NULL;
END
$$;

-- Una retención: fecha del certificado no futura; el original solo entra en la transacción de un pago ORIGINAL; el espejo es de una retención original del mismo pago, con su mismo tipo, importe y número.
CREATE FUNCTION retencion_de_pago_valida() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_pago record;
  v_original record;
BEGIN
  IF NEW.fecha_del_certificado IS NOT NULL AND NEW.fecha_del_certificado > public.pago_a_cuenta_hoy(NEW.empresa_id) THEN
    RAISE EXCEPTION 'la fecha del certificado no puede ser futura' USING ERRCODE = '23514', CONSTRAINT = 'retencion_de_pago_fecha_futura';
  END IF;
  IF NEW.anula_a IS NULL THEN
    SELECT p.registrado_en = now() AS en_la_transaccion, p.anula_a INTO v_pago
      FROM public.pago_a_proveedor p WHERE p.id = NEW.pago_id AND p.empresa_id = NEW.empresa_id;
    IF FOUND AND (v_pago.en_la_transaccion IS NOT TRUE OR v_pago.anula_a IS NOT NULL) THEN
      RAISE EXCEPTION 'la retención solo entra en la transacción de su pago, y no en un espejo' USING ERRCODE = '23514', CONSTRAINT = 'retencion_de_pago_cabecera_confirmada';
    END IF;
  ELSE
    SELECT o.anula_a, o.tipo, o.importe, o.numero INTO v_original
      FROM public.retencion_de_pago o WHERE o.id = NEW.anula_a AND o.empresa_id = NEW.empresa_id;
    IF FOUND AND (v_original.anula_a IS NOT NULL OR v_original.tipo <> NEW.tipo OR v_original.importe <> NEW.importe OR v_original.numero <> NEW.numero) THEN
      RAISE EXCEPTION 'el espejo tiene que ser la retención original con sus mismos datos, y no se anula una anulación'
        USING ERRCODE = '23514', CONSTRAINT = 'retencion_de_pago_espejo_invalido';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

-- Una versión de datos: lleva el número siguiente (1, 2, 3…, sin saltos), con fecha no futura, y solo de una retención VIGENTE (ni anulada ni de un pago anulado). La retención se lee con el pago ya bloqueado por el caso de uso.
CREATE FUNCTION dato_de_retencion_valido() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_ultimo integer;
  v_es_espejo boolean;
  v_pago uuid;
BEGIN
  IF NEW.fecha_del_certificado IS NOT NULL AND NEW.fecha_del_certificado > public.pago_a_cuenta_hoy(NEW.empresa_id) THEN
    RAISE EXCEPTION 'la fecha del certificado no puede ser futura' USING ERRCODE = '23514', CONSTRAINT = 'dato_de_retencion_fecha_futura';
  END IF;
  SELECT r.anula_a IS NOT NULL, r.pago_id INTO v_es_espejo, v_pago
    FROM public.retencion_de_pago r WHERE r.id = NEW.retencion_id AND r.empresa_id = NEW.empresa_id;
  IF NOT FOUND THEN
    RETURN NEW;                                      -- lo rechaza la clave foránea compuesta
  END IF;
  IF v_es_espejo
     OR EXISTS (SELECT 1 FROM public.retencion_de_pago e WHERE e.empresa_id = NEW.empresa_id AND e.anula_a = NEW.retencion_id)
     OR EXISTS (SELECT 1 FROM public.pago_a_proveedor e WHERE e.empresa_id = NEW.empresa_id AND e.anula_a = v_pago) THEN
    RAISE EXCEPTION 'una retención anulada no se completa' USING ERRCODE = '23514', CONSTRAINT = 'dato_de_retencion_de_retencion_anulada';
  END IF;
  SELECT coalesce(max(d.numero), 0) INTO v_ultimo
    FROM public.dato_de_retencion d WHERE d.empresa_id = NEW.empresa_id AND d.retencion_id = NEW.retencion_id;
  IF NEW.numero <> v_ultimo + 1 THEN
    RAISE EXCEPTION 'la versión de datos lleva el número siguiente (%), no %', v_ultimo + 1, NEW.numero
      USING ERRCODE = '23514', CONSTRAINT = 'dato_de_retencion_numero_salteado';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER pago_a_proveedor_validar BEFORE INSERT ON pago_a_proveedor
  FOR EACH ROW EXECUTE FUNCTION pago_a_proveedor_valido();
CREATE CONSTRAINT TRIGGER pago_a_proveedor_medios AFTER INSERT ON pago_a_proveedor
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION pago_a_proveedor_verificar_medios();
CREATE TRIGGER medio_de_pago_a_proveedor_cabecera BEFORE INSERT ON medio_de_pago_a_proveedor
  FOR EACH ROW EXECUTE FUNCTION medio_de_pago_a_proveedor_en_la_transaccion_del_pago();
CREATE CONSTRAINT TRIGGER medio_de_pago_a_proveedor_verificar AFTER INSERT ON medio_de_pago_a_proveedor
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION pago_a_proveedor_verificar_medios();
CREATE TRIGGER retencion_de_pago_validar BEFORE INSERT ON retencion_de_pago
  FOR EACH ROW EXECUTE FUNCTION retencion_de_pago_valida();
CREATE TRIGGER dato_de_retencion_validar BEFORE INSERT ON dato_de_retencion
  FOR EACH ROW EXECUTE FUNCTION dato_de_retencion_valido();

CREATE TRIGGER pago_a_proveedor_solo_insercion BEFORE UPDATE OR DELETE ON pago_a_proveedor
  FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER pago_a_proveedor_sin_truncate BEFORE TRUNCATE ON pago_a_proveedor
  FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER medio_de_pago_a_proveedor_solo_insercion BEFORE UPDATE OR DELETE ON medio_de_pago_a_proveedor
  FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER medio_de_pago_a_proveedor_sin_truncate BEFORE TRUNCATE ON medio_de_pago_a_proveedor
  FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER retencion_de_pago_solo_insercion BEFORE UPDATE OR DELETE ON retencion_de_pago
  FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER retencion_de_pago_sin_truncate BEFORE TRUNCATE ON retencion_de_pago
  FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER dato_de_retencion_solo_insercion BEFORE UPDATE OR DELETE ON dato_de_retencion
  FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER dato_de_retencion_sin_truncate BEFORE TRUNCATE ON dato_de_retencion
  FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

-- =============================================================================================
-- 6. Privilegios mínimos y seguridad por fila
-- =============================================================================================
REVOKE ALL ON pago_a_proveedor, medio_de_pago_a_proveedor, retencion_de_pago, dato_de_retencion FROM PUBLIC;
REVOKE ALL ON FUNCTION pago_a_cuenta_hoy(uuid), pago_a_proveedor_valido(), medio_de_pago_a_proveedor_en_la_transaccion_del_pago(), pago_a_proveedor_verificar_medios(),
  retencion_de_pago_valida(), dato_de_retencion_valido() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION pago_a_cuenta_hoy(uuid) TO pedernal_app;

GRANT SELECT ON pago_a_proveedor, medio_de_pago_a_proveedor, retencion_de_pago, dato_de_retencion TO pedernal_app;
GRANT INSERT (id, empresa_id, proveedor_id, tipo, fecha_de_pago, importe, caja_id, motivo_de_caja, clave_idempotencia, huella, anula_a, motivo_de_anulacion, registrado_por)
  ON pago_a_proveedor TO pedernal_app;
GRANT INSERT (empresa_id, pago_id, numero, medio, importe) ON medio_de_pago_a_proveedor TO pedernal_app;
-- SIN `archivo_id`: nace cerrado (etapa 1 sin PDF).
GRANT INSERT (id, empresa_id, pago_id, numero, tipo, descripcion, importe, numero_de_certificado, fecha_del_certificado, regimen_o_codigo, base, alicuota, referencia, anula_a,
              motivo_de_anulacion, registrado_por)
  ON retencion_de_pago TO pedernal_app;
GRANT INSERT (empresa_id, retencion_id, numero, numero_de_certificado, fecha_del_certificado, regimen_o_codigo, base, alicuota, referencia, motivo, clave_idempotencia, huella, registrado_por)
  ON dato_de_retencion TO pedernal_app;

ALTER TABLE pago_a_proveedor ENABLE ROW LEVEL SECURITY;
ALTER TABLE pago_a_proveedor FORCE ROW LEVEL SECURITY;
ALTER TABLE medio_de_pago_a_proveedor ENABLE ROW LEVEL SECURITY;
ALTER TABLE medio_de_pago_a_proveedor FORCE ROW LEVEL SECURITY;
ALTER TABLE retencion_de_pago ENABLE ROW LEVEL SECURITY;
ALTER TABLE retencion_de_pago FORCE ROW LEVEL SECURITY;
ALTER TABLE dato_de_retencion ENABLE ROW LEVEL SECURITY;
ALTER TABLE dato_de_retencion FORCE ROW LEVEL SECURITY;

CREATE POLICY pago_a_proveedor_app_leer ON pago_a_proveedor FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY pago_a_proveedor_app_alta ON pago_a_proveedor FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND registrado_por IS NOT DISTINCT FROM (SELECT app_persona_id()));
CREATE POLICY medio_de_pago_a_proveedor_app_leer ON medio_de_pago_a_proveedor FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY medio_de_pago_a_proveedor_app_alta ON medio_de_pago_a_proveedor FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY retencion_de_pago_app_leer ON retencion_de_pago FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY retencion_de_pago_app_alta ON retencion_de_pago FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND registrado_por IS NOT DISTINCT FROM (SELECT app_persona_id()));
CREATE POLICY dato_de_retencion_app_leer ON dato_de_retencion FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY dato_de_retencion_app_alta ON dato_de_retencion FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND registrado_por IS NOT DISTINCT FROM (SELECT app_persona_id()));
