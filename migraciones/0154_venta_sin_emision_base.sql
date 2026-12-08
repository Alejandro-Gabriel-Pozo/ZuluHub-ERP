-- 0154_venta_sin_emision_base: CVC-1, la base de «Comprobantes de venta cargados» (módulo técnico `venta_sin_emision`; decisiones del dueño 08/12/2026: DEC-CVC-001, DEC-CVC-005 y DEC-CVC-014). Solo AGREGA; no toca ninguna tabla existente.
-- Crea: punto_de_venta_externo (+ su número inicial por tipo), concepto_de_venta_cargada, importacion_de_comprobantes (VACÍA: la usa CVC-7),
--       comprobante_de_venta_cargado, linea_de_venta_cargada, importe_por_alicuota_de_venta_cargada.
-- NO crea: vínculo con cobros (CVC-4a), clase NUMERO_SIN_USO (Q9), tributos (Q12, fuera de v1).
-- Sin claves foráneas hacia comprobante, punto_de_venta, serie ni intento_arca (§1b): solo hacia empresa, sucursal, emisor (condición fiscal), parte y persona.
-- Reglas (las de 0037): sin SECURITY DEFINER; search_path fijo; nadie recibe DELETE ni TRUNCATE; INSERT y UPDATE por columna; RLS activa y FORZADA;
--   toda única incluye empresa_id; toda clave foránea entre tablas de empresa es COMPUESTA; dinero numeric(18,2) acotado, moneda ARS; textos por lista de permitidos.
-- Reversión: migraciones/reversiones/0154_revertir_venta_sin_emision_base.sql (frena si hay filas).
-- DEPENDE de 0001, 0005 (sucursal), 0006 (emisor), 0007 (sin_borrado), 0025 (texto_de_catalogo_valido), 0027 (medio_de_pago, par_de_cobro_validar), 0034 (parte).

DO $$
DECLARE
  v_tabla text;
BEGIN
  IF to_regclass('public.empresa') IS NULL OR to_regclass('public.persona') IS NULL OR to_regclass('public.sucursal') IS NULL
     OR to_regclass('public.emisor') IS NULL OR to_regclass('public.parte') IS NULL OR to_regclass('public.medio_de_pago') IS NULL
     OR to_regproc('public.par_de_cobro_validar') IS NULL
     OR to_regprocedure('public.fijar_version_y_fecha()') IS NULL OR to_regprocedure('public.solo_insercion()') IS NULL
     OR to_regprocedure('public.sin_borrado()') IS NULL OR to_regprocedure('public.empresa_operable(uuid)') IS NULL
     OR to_regprocedure('public.app_empresa_id()') IS NULL OR to_regprocedure('public.texto_de_catalogo_valido(text, integer)') IS NULL THEN
    RAISE EXCEPTION 'venta_sin_emision requiere 0001, 0005, 0006, 0007, 0025, 0027 y 0034 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  FOREACH v_tabla IN ARRAY ARRAY['punto_de_venta_externo', 'numero_inicial_de_punto_externo', 'concepto_de_venta_cargada', 'importacion_de_comprobantes',
      'comprobante_de_venta_cargado', 'linea_de_venta_cargada', 'importe_por_alicuota_de_venta_cargada'] LOOP
    IF to_regclass('public.' || v_tabla) IS NOT NULL THEN
      RAISE EXCEPTION 'venta_sin_emision: la tabla % ya existe; esta migración solo crea objetos nuevos', v_tabla USING ERRCODE = '55000';
    END IF;
  END LOOP;
END
$$;

-- ================================================================================================
-- Punto de venta externo: UNA sucursal por punto (DEC Q24), emisor para la condición fiscal y las letras
-- ================================================================================================
CREATE TABLE punto_de_venta_externo (
  id              uuid NOT NULL DEFAULT gen_random_uuid(),
  empresa_id      uuid NOT NULL REFERENCES empresa (id),
  emisor_id       uuid NOT NULL,
  sucursal_id     uuid NOT NULL,
  numero          integer NOT NULL CONSTRAINT pve_numero_ck CHECK (numero BETWEEN 1 AND 99998),
  estado          text NOT NULL DEFAULT 'ACTIVO' CONSTRAINT pve_estado_ck CHECK (estado IN ('ACTIVO', 'INACTIVO')),
  clave_idempotencia text NOT NULL CONSTRAINT pve_clave_ck CHECK (clave_idempotencia ~ '^[A-Za-z0-9_-]{16,128}$'),
  creado_por      uuid NOT NULL REFERENCES persona (id),
  creado_en       timestamptz NOT NULL DEFAULT now(),
  desactivado_por uuid REFERENCES persona (id),
  desactivado_en  timestamptz,
  reactivado_por  uuid REFERENCES persona (id),    -- la última reactivación; la desactivación anterior NO se borra (queda el rastro en la fila y en la auditoría)
  reactivado_en   timestamptz,
  actualizado_en  timestamptz NOT NULL DEFAULT now(),
  version         integer NOT NULL DEFAULT 1,
  CONSTRAINT punto_de_venta_externo_pkey PRIMARY KEY (id),
  CONSTRAINT pve_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT pve_clave_uk UNIQUE (empresa_id, clave_idempotencia),
  CONSTRAINT pve_emisor_fkey FOREIGN KEY (emisor_id, empresa_id) REFERENCES emisor (id, empresa_id),
  CONSTRAINT pve_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES sucursal (id, empresa_id),
  CONSTRAINT pve_desactivacion_ck CHECK ((desactivado_por IS NULL) = (desactivado_en IS NULL) AND (estado <> 'INACTIVO' OR desactivado_por IS NOT NULL)),
  CONSTRAINT pve_reactivacion_ck CHECK ((reactivado_por IS NULL) = (reactivado_en IS NULL) AND (reactivado_por IS NULL OR desactivado_por IS NOT NULL))
);
-- Un número ACTIVO por (empresa, emisor): uno desactivado libera el número.
CREATE UNIQUE INDEX pve_numero_activo_uk ON punto_de_venta_externo (empresa_id, emisor_id, numero) WHERE estado = 'ACTIVO';
-- Respaldo de «una sucursal por comprobante»: la clave que referencia el comprobante lleva la sucursal del punto.
ALTER TABLE punto_de_venta_externo ADD CONSTRAINT pve_id_sucursal_uk UNIQUE (id, empresa_id, sucursal_id);

-- Número inicial por tipo de comprobante (definición 1 del dueño). Corregible SOLO mientras no exista NINGÚN comprobante (ni anulado) de (punto, tipo): DEC-CVC-016, reversible.
CREATE TABLE numero_inicial_de_punto_externo (
  empresa_id  uuid NOT NULL REFERENCES empresa (id),
  punto_id    uuid NOT NULL,
  tipo        text NOT NULL CONSTRAINT nipe_tipo_ck CHECK (tipo IN ('FACTURA_A', 'FACTURA_B', 'FACTURA_C', 'NOTA_DEBITO_A', 'NOTA_DEBITO_B',
                'NOTA_DEBITO_C', 'NOTA_CREDITO_A', 'NOTA_CREDITO_B', 'NOTA_CREDITO_C')),
  numero      integer NOT NULL CONSTRAINT nipe_numero_ck CHECK (numero BETWEEN 1 AND 99999999),
  creado_en   timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  version     integer NOT NULL DEFAULT 1,
  CONSTRAINT numero_inicial_de_punto_externo_pkey PRIMARY KEY (empresa_id, punto_id, tipo),
  CONSTRAINT nipe_punto_fkey FOREIGN KEY (punto_id, empresa_id) REFERENCES punto_de_venta_externo (id, empresa_id)
);

-- ================================================================================================
-- Conceptos: lista propia por empresa que NACE VACÍA (DEC-CVC-005), espejo de rubro_de_gasto
-- ================================================================================================
CREATE TABLE concepto_de_venta_cargada (
  id                    uuid NOT NULL DEFAULT gen_random_uuid(),
  empresa_id            uuid NOT NULL REFERENCES empresa (id),
  nombre                text NOT NULL CONSTRAINT cvc_nombre_ck CHECK (texto_de_catalogo_valido(nombre, 80)),
  nombre_clave          text NOT NULL CONSTRAINT cvc_nombre_clave_ck CHECK (nombre_clave = lower(nombre_clave) AND char_length(nombre_clave) BETWEEN 1 AND 80),
  alicuota_por_defecto  text NOT NULL CONSTRAINT cvc_alicuota_ck CHECK (alicuota_por_defecto IN ('0', '2.5', '5', '10.5', '21', '27', 'EXENTO', 'NO_GRAVADO')),
  activo                boolean NOT NULL DEFAULT true,
  clave_idempotencia    text NOT NULL CONSTRAINT cvc_clave_ck CHECK (clave_idempotencia ~ '^[A-Za-z0-9_-]{16,128}$'),
  creado_por            uuid NOT NULL REFERENCES persona (id),
  creado_en             timestamptz NOT NULL DEFAULT now(),
  actualizado_en        timestamptz NOT NULL DEFAULT now(),
  version               integer NOT NULL DEFAULT 1,
  CONSTRAINT concepto_de_venta_cargada_pkey PRIMARY KEY (id),
  CONSTRAINT cvc_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT cvc_nombre_uk UNIQUE (empresa_id, nombre_clave),
  CONSTRAINT cvc_clave_uk UNIQUE (empresa_id, clave_idempotencia)
);

-- ================================================================================================
-- Importaciones (VACÍA en CVC-1; la llena CVC-7): solo el resultado y el hash del archivo (Q27, recomendado)
-- ================================================================================================
CREATE TABLE importacion_de_comprobantes (
  id                 uuid NOT NULL DEFAULT gen_random_uuid(),
  empresa_id         uuid NOT NULL REFERENCES empresa (id),
  sha256             text NOT NULL CONSTRAINT idc_sha_ck CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  cantidad_nuevas    integer NOT NULL CONSTRAINT idc_nuevas_ck CHECK (cantidad_nuevas >= 0),
  cantidad_ya_cargadas integer NOT NULL CONSTRAINT idc_ya_ck CHECK (cantidad_ya_cargadas >= 0),
  cantidad_con_problemas integer NOT NULL CONSTRAINT idc_prob_ck CHECK (cantidad_con_problemas >= 0),
  estado             text NOT NULL DEFAULT 'VISTA_PREVIA' CONSTRAINT idc_estado_ck CHECK (estado IN ('VISTA_PREVIA', 'CONFIRMADA', 'DESCARTADA')),
  clave_de_confirmacion text CONSTRAINT idc_clave_ck CHECK (clave_de_confirmacion IS NULL OR clave_de_confirmacion ~ '^[A-Za-z0-9_-]{16,128}$'),
  subida_por         uuid NOT NULL REFERENCES persona (id),
  subida_en          timestamptz NOT NULL DEFAULT now(),
  actualizado_en     timestamptz NOT NULL DEFAULT now(),
  version            integer NOT NULL DEFAULT 1,
  CONSTRAINT importacion_de_comprobantes_pkey PRIMARY KEY (id),
  CONSTRAINT idc_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT idc_confirmacion_uk UNIQUE (empresa_id, clave_de_confirmacion),
  CONSTRAINT idc_confirmada_ck CHECK ((estado = 'CONFIRMADA') = (clave_de_confirmacion IS NOT NULL))
);

-- ================================================================================================
-- Comprobante de venta cargado (espejo de comprobante_de_proveedor) y sus hijas
-- ================================================================================================
CREATE TABLE comprobante_de_venta_cargado (
  id                 uuid NOT NULL DEFAULT gen_random_uuid(),
  empresa_id         uuid NOT NULL REFERENCES empresa (id),
  punto_de_venta_externo_id uuid NOT NULL,
  sucursal_id        uuid NOT NULL,                -- = la del punto (FK compuesta con sucursal): el punto determina la sucursal (Q24)
  clase              text NOT NULL CONSTRAINT cvc_c_clase_ck CHECK (clase IN ('FACTURA', 'NOTA_DE_DEBITO', 'NOTA_DE_CREDITO')),
  tipo               text NOT NULL CONSTRAINT cvc_c_tipo_ck CHECK (tipo IN ('FACTURA_A', 'FACTURA_B', 'FACTURA_C', 'NOTA_DEBITO_A', 'NOTA_DEBITO_B',
                       'NOTA_DEBITO_C', 'NOTA_CREDITO_A', 'NOTA_CREDITO_B', 'NOTA_CREDITO_C')),
  numero             integer NOT NULL CONSTRAINT cvc_c_numero_ck CHECK (numero BETWEEN 1 AND 99999999),
  fecha_del_comprobante date NOT NULL,
  fecha_de_servicio_desde date,
  fecha_de_servicio_hasta date,
  fecha_de_vencimiento_de_pago date,
  cliente_id         uuid,                         -- NULL = consumidor final no registrado
  receptor_documento text CONSTRAINT cvc_c_documento_ck CHECK (receptor_documento IS NULL OR texto_de_catalogo_valido(receptor_documento, 40)),
  receptor_nombre    text CONSTRAINT cvc_c_receptor_ck CHECK (receptor_nombre IS NULL OR texto_de_catalogo_valido(receptor_nombre, 200)),
  factura_asociada_id uuid,                        -- obligatoria en la nota de crédito
  reemplaza_a        uuid,
  neto_gravado       numeric(18,2) CONSTRAINT cvc_c_neto_ck CHECK (neto_gravado >= 0 AND neto_gravado < 10000000000000000),
  no_gravado         numeric(18,2) CONSTRAINT cvc_c_no_gravado_ck CHECK (no_gravado >= 0 AND no_gravado < 10000000000000000),
  exento             numeric(18,2) CONSTRAINT cvc_c_exento_ck CHECK (exento >= 0 AND exento < 10000000000000000),
  iva                numeric(18,2) CONSTRAINT cvc_c_iva_ck CHECK (iva >= 0 AND iva < 10000000000000000),
  total              numeric(18,2) NOT NULL CONSTRAINT cvc_c_total_ck CHECK (total >= 0 AND total < 10000000000000000),
  moneda             char(3) NOT NULL DEFAULT 'ARS' CONSTRAINT cvc_c_moneda_ck CHECK (moneda = 'ARS'),
  medio_de_pago_id   uuid,                         -- el manual elige solo el medio (maqueta 3b2: sin cuenta ni tarjeta); NULL = pendiente, a cuenta o derivado de cobros (CVC-4a)
  a_cuenta           boolean NOT NULL DEFAULT false, -- «Sin cobro todavía (a cuenta)»: valor propio del módulo (DEC-CVC-015)
  referencia         text CONSTRAINT cvc_c_referencia_ck CHECK (referencia IS NULL OR texto_de_catalogo_valido(referencia, 200)),
  cae                text CONSTRAINT cvc_c_cae_ck CHECK (cae IS NULL OR cae ~ '^[0-9]{14}$'),
  cae_vencimiento    date,
  origen             text NOT NULL DEFAULT 'MANUAL' CONSTRAINT cvc_c_origen_ck CHECK (origen IN ('MANUAL', 'ARCA')),
  importacion_id     uuid,
  fila_de_importacion integer CONSTRAINT cvc_c_fila_ck CHECK (fila_de_importacion IS NULL OR fila_de_importacion >= 1),
  estado             text NOT NULL DEFAULT 'REGISTRADO' CONSTRAINT cvc_c_estado_ck CHECK (estado IN ('PENDIENTE_DE_COMPLETAR', 'REGISTRADO', 'ANULADO')),
  fecha_negocio      date NOT NULL,
  registrado_en      timestamptz NOT NULL DEFAULT now(),
  registrado_por     uuid NOT NULL REFERENCES persona (id),
  clave_idempotencia text NOT NULL CONSTRAINT cvc_c_clave_ck CHECK (clave_idempotencia ~ '^[A-Za-z0-9_-]{16,128}$'),
  huella             text NOT NULL CONSTRAINT cvc_c_huella_ck CHECK (huella ~ '^[0-9a-f]{64}$'),
  completado_por     uuid REFERENCES persona (id),
  completado_en      timestamptz,
  anulado_por        uuid REFERENCES persona (id),
  anulado_en         timestamptz,
  motivo_de_anulacion text CONSTRAINT cvc_c_motivo_ck CHECK (motivo_de_anulacion IS NULL OR texto_de_catalogo_valido(motivo_de_anulacion, 500)),
  actualizado_en     timestamptz NOT NULL DEFAULT now(),
  version            integer NOT NULL DEFAULT 1,
  CONSTRAINT comprobante_de_venta_cargado_pkey PRIMARY KEY (id),
  CONSTRAINT cvc_c_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT cvc_c_clave_uk UNIQUE (empresa_id, clave_idempotencia),
  CONSTRAINT cvc_c_punto_fkey FOREIGN KEY (punto_de_venta_externo_id, empresa_id, sucursal_id) REFERENCES punto_de_venta_externo (id, empresa_id, sucursal_id),
  CONSTRAINT cvc_c_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES sucursal (id, empresa_id),
  CONSTRAINT cvc_c_medio_fkey FOREIGN KEY (medio_de_pago_id, empresa_id) REFERENCES medio_de_pago (id, empresa_id),
  CONSTRAINT cvc_c_cliente_fkey FOREIGN KEY (cliente_id, empresa_id) REFERENCES parte (id, empresa_id),
  CONSTRAINT cvc_c_factura_fkey FOREIGN KEY (factura_asociada_id, empresa_id) REFERENCES comprobante_de_venta_cargado (id, empresa_id),
  CONSTRAINT cvc_c_reemplaza_fkey FOREIGN KEY (reemplaza_a, empresa_id) REFERENCES comprobante_de_venta_cargado (id, empresa_id),
  CONSTRAINT cvc_c_importacion_fkey FOREIGN KEY (importacion_id, empresa_id) REFERENCES importacion_de_comprobantes (id, empresa_id),
  CONSTRAINT cvc_c_clase_tipo_ck CHECK ((clase = 'FACTURA' AND tipo LIKE 'FACTURA\_%') OR (clase = 'NOTA_DE_DEBITO' AND tipo LIKE 'NOTA\_DEBITO\_%')
    OR (clase = 'NOTA_DE_CREDITO' AND tipo LIKE 'NOTA\_CREDITO\_%')),
  CONSTRAINT cvc_c_nota_ck CHECK ((clase = 'NOTA_DE_CREDITO') <= (factura_asociada_id IS NOT NULL)),
  CONSTRAINT cvc_c_factura_sin_asociada_ck CHECK (clase <> 'FACTURA' OR factura_asociada_id IS NULL),
  CONSTRAINT cvc_c_servicio_ck CHECK (fecha_de_servicio_desde IS NULL OR fecha_de_servicio_hasta IS NULL OR fecha_de_servicio_desde <= fecha_de_servicio_hasta),
  CONSTRAINT cvc_c_cae_venc_ck CHECK (cae_vencimiento IS NULL OR cae IS NOT NULL),
  CONSTRAINT cvc_c_importacion_forma_ck CHECK ((origen = 'ARCA') = (importacion_id IS NOT NULL) AND (importacion_id IS NULL) = (fila_de_importacion IS NULL)),
  -- El desglose es obligatorio salvo en un pendiente que trae solo el total (a confirmar con el archivo real, §9j punto 5).
  CONSTRAINT cvc_c_desglose_ck CHECK ((estado = 'PENDIENTE_DE_COMPLETAR' AND neto_gravado IS NULL AND no_gravado IS NULL AND exento IS NULL AND iva IS NULL)
    OR (neto_gravado IS NOT NULL AND no_gravado IS NOT NULL AND exento IS NOT NULL AND iva IS NOT NULL AND total = neto_gravado + no_gravado + exento + iva)),
  -- Medio (CHECK mínimo de CVC-1; sin vínculos todavía): a cuenta excluye medio; pendiente no lleva ni medio ni a cuenta; registrado lleva medio o a cuenta.
  -- OJO CVC-4a: al existir los vínculos, un REGISTRADO con cobros vinculados deriva el medio de ellos (medio NULL): esta última regla se REEMPLAZA entonces
  -- por la de «sin cobros vinculados ⇒ medio o a cuenta» (se suelta y se vuelve a crear el CHECK en esa migración; aditivo sobre los datos).
  CONSTRAINT cvc_c_medio_exclusivo_ck CHECK (NOT a_cuenta OR medio_de_pago_id IS NULL),
  CONSTRAINT cvc_c_medio_pendiente_ck CHECK ((estado = 'PENDIENTE_DE_COMPLETAR') = (medio_de_pago_id IS NULL AND NOT a_cuenta) OR estado = 'ANULADO'),
  CONSTRAINT cvc_c_completado_ck CHECK ((completado_por IS NULL) = (completado_en IS NULL) AND (estado <> 'PENDIENTE_DE_COMPLETAR' OR completado_por IS NULL)),
  CONSTRAINT cvc_c_anulacion_ck CHECK ((estado = 'ANULADO') = (anulado_por IS NOT NULL AND anulado_en IS NOT NULL AND motivo_de_anulacion IS NOT NULL))
);
-- La A discrimina IVA (neto + IVA); B y C van con total: el control fino lo hace el servidor con la primitiva comprobante-fiscal (CVC-2).
-- Duplicado único: no se carga dos veces; el anulado libera el número (§3.6).
CREATE UNIQUE INDEX cvc_c_duplicado_uk ON comprobante_de_venta_cargado (empresa_id, punto_de_venta_externo_id, tipo, numero) WHERE estado <> 'ANULADO';
-- Un reemplazo por comprobante (corregir = anular + crear con reemplaza_a).
CREATE UNIQUE INDEX cvc_c_reemplaza_uk ON comprobante_de_venta_cargado (empresa_id, reemplaza_a) WHERE reemplaza_a IS NOT NULL;
CREATE INDEX cvc_c_lista_idx ON comprobante_de_venta_cargado (empresa_id, sucursal_id, fecha_del_comprobante DESC, id);

CREATE TABLE linea_de_venta_cargada (
  empresa_id     uuid NOT NULL REFERENCES empresa (id),
  comprobante_id uuid NOT NULL,
  numero         integer NOT NULL CONSTRAINT lvc_numero_ck CHECK (numero >= 1),
  concepto_id    uuid NOT NULL,
  concepto_nombre text NOT NULL CONSTRAINT lvc_nombre_ck CHECK (texto_de_catalogo_valido(concepto_nombre, 80)),  -- conserva lo que dice el papel
  alicuota       text NOT NULL CONSTRAINT lvc_alicuota_ck CHECK (alicuota IN ('0', '2.5', '5', '10.5', '21', '27', 'EXENTO', 'NO_GRAVADO')),
  neto           numeric(18,2) NOT NULL CONSTRAINT lvc_neto_ck CHECK (neto >= 0 AND neto < 10000000000000000),
  iva            numeric(18,2) NOT NULL CONSTRAINT lvc_iva_ck CHECK (iva >= 0 AND iva < 10000000000000000),
  registrado_en  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lvc_iva_alicuota_ck CHECK (alicuota NOT IN ('0', 'EXENTO', 'NO_GRAVADO') OR iva = 0),
  CONSTRAINT linea_de_venta_cargada_pkey PRIMARY KEY (empresa_id, comprobante_id, numero),
  CONSTRAINT lvc_comprobante_fkey FOREIGN KEY (comprobante_id, empresa_id) REFERENCES comprobante_de_venta_cargado (id, empresa_id),
  CONSTRAINT lvc_concepto_fkey FOREIGN KEY (concepto_id, empresa_id) REFERENCES concepto_de_venta_cargada (id, empresa_id)
);

CREATE TABLE importe_por_alicuota_de_venta_cargada (
  empresa_id     uuid NOT NULL REFERENCES empresa (id),
  comprobante_id uuid NOT NULL,
  alicuota       text NOT NULL CONSTRAINT ipavc_alicuota_ck CHECK (alicuota IN ('0', '2.5', '5', '10.5', '21', '27', 'EXENTO', 'NO_GRAVADO')),
  neto           numeric(18,2) NOT NULL CONSTRAINT ipavc_neto_ck CHECK (neto >= 0 AND neto < 10000000000000000),
  iva            numeric(18,2) NOT NULL CONSTRAINT ipavc_iva_ck CHECK (iva >= 0 AND iva < 10000000000000000),
  registrado_en  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT importe_por_alicuota_de_venta_cargada_pkey PRIMARY KEY (empresa_id, comprobante_id, alicuota),
  CONSTRAINT ipavc_comprobante_fkey FOREIGN KEY (comprobante_id, empresa_id) REFERENCES comprobante_de_venta_cargado (id, empresa_id)
);

-- ================================================================================================
-- Disparadores (propios del módulo: no se reusan los de compras_*; ninguno es SECURITY DEFINER)
-- ================================================================================================
-- La base fija registrado_en y la fecha de negocio (zona de la empresa, UTC-3 en Argentina).
CREATE FUNCTION ventas_cargadas_preparar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_zona text;
BEGIN
  NEW.registrado_en := now();
  SELECT e.zona_horaria INTO v_zona FROM public.empresa e WHERE e.id = NEW.empresa_id;
  NEW.fecha_negocio := (now() AT TIME ZONE v_zona)::date;
  RETURN NEW;
END
$$;

-- Transiciones (§9j punto 5): PENDIENTE→REGISTRADO (completar, una vez), PENDIENTE→ANULADO y REGISTRADO→ANULADO; no vuelve atrás y un ANULADO no cambia más.
-- Qué columnas pueden cambiar en cada transición (todo lo demás es inmutable). Un UPDATE que no cambia el estado no puede cambiar nada.
--   · PENDIENTE→REGISTRADO: el desglose que trae el reparto (neto_gravado, no_gravado, exento, iva), el medio o «a cuenta», y completado_por/en (obligatorios).
--     El dato de ARCA (punto, tipo, número, fecha, total, CAE, cliente, sucursal) no se edita jamás.
--   · → ANULADO: solo anulado_por/en y el motivo (obligatorios por cvc_c_anulacion_ck).
CREATE FUNCTION ventas_cargadas_solo_cambia_estado() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_columnas text[] := ARRAY['version', 'actualizado_en'];
BEGIN
  IF OLD.estado = 'ANULADO' THEN
    RAISE EXCEPTION 'un comprobante anulado no cambia más' USING ERRCODE = '23514', CONSTRAINT = TG_TABLE_NAME || '_anulado_inmutable';
  END IF;
  IF NEW.estado = OLD.estado THEN
    NULL;  -- nada más que version y actualizado_en
  ELSIF OLD.estado = 'PENDIENTE_DE_COMPLETAR' AND NEW.estado = 'REGISTRADO' THEN
    IF NEW.completado_por IS DISTINCT FROM (SELECT public.app_persona_id()) THEN
      RAISE EXCEPTION 'completar deja quién: la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = TG_TABLE_NAME || '_completado_obligatorio';
    END IF;
    NEW.completado_en := now();  -- lo fija la base, como registrado_en: la excepción «la hija entra si completado_en = now()» no depende del caso de uso
    v_columnas := v_columnas || ARRAY['estado', 'neto_gravado', 'no_gravado', 'exento', 'iva', 'medio_de_pago_id', 'a_cuenta', 'completado_por', 'completado_en'];
  ELSIF NEW.estado = 'ANULADO' AND OLD.estado IN ('PENDIENTE_DE_COMPLETAR', 'REGISTRADO') THEN
    IF OLD.clase = 'FACTURA' THEN
      -- Primero se bloquea la factura (la misma fila que toma FOR UPDATE una nota al entrar): así «anular la factura» y «entrar una nota» se turnan y nunca queda
      -- una factura ANULADA con una nota vigente. Después se mira si tiene notas (NC o ND) no anuladas.
      PERFORM 1 FROM public.comprobante_de_venta_cargado f WHERE f.id = OLD.id AND f.empresa_id = OLD.empresa_id FOR UPDATE;
      IF EXISTS (SELECT 1 FROM public.comprobante_de_venta_cargado n
                  WHERE n.empresa_id = OLD.empresa_id AND n.factura_asociada_id = OLD.id AND n.estado <> 'ANULADO') THEN
        RAISE EXCEPTION 'la factura tiene notas vigentes: primero se anulan las notas' USING ERRCODE = '23514', CONSTRAINT = 'cvc_c_factura_con_notas';
      END IF;
    END IF;
    IF NEW.anulado_por IS DISTINCT FROM (SELECT public.app_persona_id()) THEN
      RAISE EXCEPTION 'anular deja quién: la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = TG_TABLE_NAME || '_anulado_por';
    END IF;
    v_columnas := v_columnas || ARRAY['estado', 'anulado_por', 'anulado_en', 'motivo_de_anulacion'];
  ELSE
    RAISE EXCEPTION 'transición de estado no permitida: % -> %', OLD.estado, NEW.estado USING ERRCODE = '23514', CONSTRAINT = TG_TABLE_NAME || '_transicion_invalida';
  END IF;
  IF (to_jsonb(NEW) - v_columnas) IS DISTINCT FROM (to_jsonb(OLD) - v_columnas) THEN
    RAISE EXCEPTION 'esta transición no puede cambiar esos datos: el resto es inmutable' USING ERRCODE = '23514', CONSTRAINT = TG_TABLE_NAME || '_inmutable';
  END IF;
  RETURN NEW;
END
$$;

-- Punto externo: ACTIVO→INACTIVO deja quién (lo manda el caso de uso) y cuándo (lo fija la base: desactivado_*); INACTIVO→ACTIVO igual con reactivado_*, y NO borra la desactivación anterior.
-- Número, emisor, sucursal y clave son inmutables. (Que el número reactivado no sea hoy un punto del sistema ACTIVO lo controla el caso de uso, DEC-CVC-014.)
CREATE FUNCTION ventas_cargadas_punto_transicion() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF (to_jsonb(NEW) - ARRAY['estado', 'desactivado_por', 'desactivado_en', 'reactivado_por', 'reactivado_en', 'version', 'actualizado_en']) IS DISTINCT FROM
     (to_jsonb(OLD) - ARRAY['estado', 'desactivado_por', 'desactivado_en', 'reactivado_por', 'reactivado_en', 'version', 'actualizado_en']) THEN
    RAISE EXCEPTION 'el punto de venta externo solo cambia su estado' USING ERRCODE = '23514', CONSTRAINT = 'punto_de_venta_externo_inmutable';
  END IF;
  IF NEW.estado = OLD.estado THEN
    IF (NEW.desactivado_por, NEW.desactivado_en, NEW.reactivado_por, NEW.reactivado_en) IS DISTINCT FROM (OLD.desactivado_por, OLD.desactivado_en, OLD.reactivado_por, OLD.reactivado_en) THEN
      RAISE EXCEPTION 'el rastro de desactivación y reactivación solo se escribe al cambiar el estado' USING ERRCODE = '23514', CONSTRAINT = 'punto_de_venta_externo_rastro';
    END IF;
  ELSIF OLD.estado = 'ACTIVO' AND NEW.estado = 'INACTIVO' THEN
    IF NEW.desactivado_por IS DISTINCT FROM (SELECT public.app_persona_id()) THEN
      RAISE EXCEPTION 'desactivar deja quién: la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'punto_de_venta_externo_rastro';
    END IF;
    NEW.desactivado_en := now();  -- el cuándo lo fija la base, como completado_en
  ELSIF OLD.estado = 'INACTIVO' AND NEW.estado = 'ACTIVO' THEN
    IF NEW.reactivado_por IS DISTINCT FROM (SELECT public.app_persona_id()) OR (NEW.desactivado_por, NEW.desactivado_en) IS DISTINCT FROM (OLD.desactivado_por, OLD.desactivado_en) THEN
      RAISE EXCEPTION 'reactivar deja quién (la persona del contexto) y conserva la desactivación' USING ERRCODE = '23514', CONSTRAINT = 'punto_de_venta_externo_rastro';
    END IF;
    NEW.reactivado_en := now();
  END IF;
  RETURN NEW;
END
$$;

-- Número inicial: solo cambia `numero`, y solo si el punto no tiene ningún comprobante (ni anulado) de ese tipo; después queda congelado.
-- La corrección queda en la auditoría (quién, cuándo, valor anterior y nuevo) en la misma transacción: lo escribe el caso de uso.
CREATE FUNCTION ventas_cargadas_numero_inicial_corregible() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF (to_jsonb(NEW) - ARRAY['numero', 'version', 'actualizado_en']) IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['numero', 'version', 'actualizado_en']) THEN
    RAISE EXCEPTION 'del número inicial solo cambia el número' USING ERRCODE = '23514', CONSTRAINT = 'numero_inicial_de_punto_externo_inmutable';
  END IF;
  IF EXISTS (SELECT 1 FROM public.comprobante_de_venta_cargado c
              WHERE c.empresa_id = OLD.empresa_id AND c.punto_de_venta_externo_id = OLD.punto_id AND c.tipo = OLD.tipo) THEN
    RAISE EXCEPTION 'el punto ya tiene comprobantes de este tipo: el número inicial quedó congelado' USING ERRCODE = '23514', CONSTRAINT = 'numero_inicial_de_punto_externo_congelado';
  END IF;
  RETURN NEW;
END
$$;

-- Importación: solo VISTA_PREVIA→CONFIRMADA o →DESCARTADA (una vez); la clave de confirmación se escribe solo al confirmar (idc_confirmada_ck lo exige).
-- Confirmar dos veces con la misma clave NO llega acá (el caso de uso lee la CONFIRMADA y devuelve lo hecho); con otra clave, el UPDATE se rechaza.
CREATE FUNCTION ventas_cargadas_importacion_transicion() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF OLD.estado <> 'VISTA_PREVIA' OR NEW.estado NOT IN ('CONFIRMADA', 'DESCARTADA') THEN
    RAISE EXCEPTION 'la importación solo pasa de VISTA_PREVIA a CONFIRMADA o DESCARTADA: % -> %', OLD.estado, NEW.estado
      USING ERRCODE = '23514', CONSTRAINT = 'importacion_de_comprobantes_transicion_invalida';
  END IF;
  IF (to_jsonb(NEW) - ARRAY['estado', 'clave_de_confirmacion', 'version', 'actualizado_en']) IS DISTINCT FROM
     (to_jsonb(OLD) - ARRAY['estado', 'clave_de_confirmacion', 'version', 'actualizado_en']) THEN
    RAISE EXCEPTION 'la importación solo cambia su estado' USING ERRCODE = '23514', CONSTRAINT = 'importacion_de_comprobantes_inmutable';
  END IF;
  RETURN NEW;
END
$$;

-- Una línea (o un importe) solo entra en la MISMA transacción que su cabecera: la que la crea o la que completa el pendiente (completado_en = now()).
CREATE FUNCTION ventas_cargadas_hija_en_la_transaccion_de_su_cabecera() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_ok boolean;
BEGIN
  SELECT (c.registrado_en = now() OR c.completado_en = now()) INTO v_ok FROM public.comprobante_de_venta_cargado c WHERE c.id = NEW.comprobante_id AND c.empresa_id = NEW.empresa_id;
  IF v_ok IS NOT TRUE THEN
    RAISE EXCEPTION 'la línea solo entra en la transacción de su cabecera' USING ERRCODE = '23514', CONSTRAINT = TG_TABLE_NAME || '_cabecera_confirmada';
  END IF;
  RETURN NEW;
END
$$;

-- El medio existe en la empresa y está activo: la MISMA función de la base que valida los cobros de caja (par_de_cobro_validar, 0027), sin cuenta.
CREATE FUNCTION ventas_cargadas_validar_medio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.medio_de_pago_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.medio_de_pago_id IS DISTINCT FROM OLD.medio_de_pago_id) THEN
    PERFORM public.par_de_cobro_validar('comprobante_de_venta_cargado', NEW.empresa_id, NEW.sucursal_id, NEW.medio_de_pago_id, NULL, true);
  END IF;
  RETURN NEW;
END
$$;

-- Punto activo y notas: un comprobante nuevo solo entra contra un punto ACTIVO; la letra de una nota es la de su factura y la fecha no es anterior (§3.7); la NC no acredita más que el saldo (suma de NC vigentes <= total de la factura)
-- y el control de saldo se hace con la factura bloqueada FOR UPDATE, así dos notas a la vez se turnan.
CREATE FUNCTION ventas_cargadas_validar_nota() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_factura public.comprobante_de_venta_cargado%ROWTYPE;
  v_acreditado numeric(18,2);
  v_estado_del_punto text;
BEGIN
  -- Un comprobante NUEVO solo entra contra un punto ACTIVO (los ya cargados no se tocan). FOR SHARE: desactivar el punto y cargar a la vez se turnan.
  SELECT p.estado INTO v_estado_del_punto FROM public.punto_de_venta_externo p
    WHERE p.id = NEW.punto_de_venta_externo_id AND p.empresa_id = NEW.empresa_id FOR SHARE;
  IF v_estado_del_punto IS DISTINCT FROM 'ACTIVO' THEN
    RAISE EXCEPTION 'el punto de venta externo no está activo' USING ERRCODE = '23514', CONSTRAINT = 'cvc_c_punto_inactivo';
  END IF;
  IF NEW.factura_asociada_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT * INTO v_factura FROM public.comprobante_de_venta_cargado f WHERE f.id = NEW.factura_asociada_id AND f.empresa_id = NEW.empresa_id FOR UPDATE;
  IF NOT FOUND OR v_factura.clase <> 'FACTURA' OR v_factura.estado = 'ANULADO' OR v_factura.punto_de_venta_externo_id <> NEW.punto_de_venta_externo_id
     OR right(v_factura.tipo, 1) <> right(NEW.tipo, 1) OR NEW.fecha_del_comprobante < v_factura.fecha_del_comprobante THEN
    RAISE EXCEPTION 'la nota no corresponde a su factura (clase, anulada, punto, letra o fecha)' USING ERRCODE = '23514', CONSTRAINT = 'cvc_c_nota_factura_ck';
  END IF;
  IF NEW.clase = 'NOTA_DE_CREDITO' THEN
    SELECT COALESCE(sum(n.total), 0) INTO v_acreditado FROM public.comprobante_de_venta_cargado n
      WHERE n.empresa_id = NEW.empresa_id AND n.factura_asociada_id = NEW.factura_asociada_id AND n.clase = 'NOTA_DE_CREDITO' AND n.estado <> 'ANULADO';
    IF v_acreditado + NEW.total > v_factura.total THEN
      RAISE EXCEPTION 'la nota de crédito supera el saldo de la factura' USING ERRCODE = '23514', CONSTRAINT = 'cvc_c_nc_saldo_ck';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

-- Coherencia cabecera ↔ líneas ↔ importes por alícuota, verificada AL CONFIRMAR la transacción (así la cabecera y sus hijas entran juntas o no entra nada):
--   · REGISTRADO: al menos una línea; Σ neto de líneas gravadas (alícuota 0 a 27) = neto_gravado, Σ EXENTO = exento, Σ NO_GRAVADO = no_gravado, Σ iva = iva;
--     y el importe por alícuota es EXACTAMENTE el agrupado de las líneas (mismas alícuotas, mismo neto y mismo IVA).
--   · PENDIENTE_DE_COMPLETAR y ANULADO: no se mira (el pendiente no tiene líneas todavía; el anulado conserva las que tenía).
CREATE FUNCTION ventas_cargadas_cuadrar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_c public.comprobante_de_venta_cargado%ROWTYPE;
  v_lineas bigint;
  v_gravado numeric(18,2);
  v_exento numeric(18,2);
  v_no_gravado numeric(18,2);
  v_iva numeric(18,2);
BEGIN
  SELECT * INTO v_c FROM public.comprobante_de_venta_cargado c WHERE c.id = NEW.id AND c.empresa_id = NEW.empresa_id;
  IF NOT FOUND OR v_c.estado <> 'REGISTRADO' THEN
    RETURN NULL;
  END IF;
  SELECT count(*),
         COALESCE(sum(l.neto) FILTER (WHERE l.alicuota NOT IN ('EXENTO', 'NO_GRAVADO')), 0),
         COALESCE(sum(l.neto) FILTER (WHERE l.alicuota = 'EXENTO'), 0),
         COALESCE(sum(l.neto) FILTER (WHERE l.alicuota = 'NO_GRAVADO'), 0),
         COALESCE(sum(l.iva), 0)
    INTO v_lineas, v_gravado, v_exento, v_no_gravado, v_iva
    FROM public.linea_de_venta_cargada l WHERE l.empresa_id = v_c.empresa_id AND l.comprobante_id = v_c.id;
  IF v_lineas < 1 OR v_gravado <> v_c.neto_gravado OR v_exento <> v_c.exento OR v_no_gravado <> v_c.no_gravado OR v_iva <> v_c.iva THEN
    RAISE EXCEPTION 'las líneas no cierran con el comprobante' USING ERRCODE = '23514', CONSTRAINT = 'cvc_c_lineas_cierran_ck';
  END IF;
  IF EXISTS (
       (SELECT l.alicuota, sum(l.neto) AS neto, sum(l.iva) AS iva FROM public.linea_de_venta_cargada l
          WHERE l.empresa_id = v_c.empresa_id AND l.comprobante_id = v_c.id GROUP BY l.alicuota
        EXCEPT
        SELECT i.alicuota, i.neto, i.iva FROM public.importe_por_alicuota_de_venta_cargada i WHERE i.empresa_id = v_c.empresa_id AND i.comprobante_id = v_c.id)
       UNION ALL
       (SELECT i.alicuota, i.neto, i.iva FROM public.importe_por_alicuota_de_venta_cargada i WHERE i.empresa_id = v_c.empresa_id AND i.comprobante_id = v_c.id
        EXCEPT
        SELECT l.alicuota, sum(l.neto), sum(l.iva) FROM public.linea_de_venta_cargada l
          WHERE l.empresa_id = v_c.empresa_id AND l.comprobante_id = v_c.id GROUP BY l.alicuota)) THEN
    RAISE EXCEPTION 'el importe por alícuota no cierra con las líneas' USING ERRCODE = '23514', CONSTRAINT = 'cvc_c_importes_cierran_ck';
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER pve_transicion BEFORE UPDATE ON punto_de_venta_externo FOR EACH ROW EXECUTE FUNCTION ventas_cargadas_punto_transicion();
CREATE TRIGGER pve_version BEFORE UPDATE ON punto_de_venta_externo FOR EACH ROW EXECUTE FUNCTION fijar_version_y_fecha();
CREATE TRIGGER concepto_version BEFORE UPDATE ON concepto_de_venta_cargada FOR EACH ROW EXECUTE FUNCTION fijar_version_y_fecha();
CREATE TRIGGER importacion_version BEFORE UPDATE ON importacion_de_comprobantes FOR EACH ROW EXECUTE FUNCTION fijar_version_y_fecha();
CREATE TRIGGER comprobante_cargado_preparar BEFORE INSERT ON comprobante_de_venta_cargado FOR EACH ROW EXECUTE FUNCTION ventas_cargadas_preparar();
CREATE TRIGGER comprobante_cargado_medio BEFORE INSERT OR UPDATE OF medio_de_pago_id ON comprobante_de_venta_cargado FOR EACH ROW
  EXECUTE FUNCTION ventas_cargadas_validar_medio();
CREATE TRIGGER comprobante_cargado_nota BEFORE INSERT ON comprobante_de_venta_cargado FOR EACH ROW EXECUTE FUNCTION ventas_cargadas_validar_nota();
CREATE TRIGGER comprobante_cargado_estado BEFORE UPDATE ON comprobante_de_venta_cargado FOR EACH ROW EXECUTE FUNCTION ventas_cargadas_solo_cambia_estado();
CREATE CONSTRAINT TRIGGER comprobante_cargado_cuadra AFTER INSERT OR UPDATE ON comprobante_de_venta_cargado DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION ventas_cargadas_cuadrar();
CREATE TRIGGER importacion_transicion BEFORE UPDATE ON importacion_de_comprobantes FOR EACH ROW EXECUTE FUNCTION ventas_cargadas_importacion_transicion();
CREATE TRIGGER comprobante_cargado_version BEFORE UPDATE ON comprobante_de_venta_cargado FOR EACH ROW EXECUTE FUNCTION fijar_version_y_fecha();
CREATE TRIGGER linea_cargada_cabecera BEFORE INSERT ON linea_de_venta_cargada FOR EACH ROW EXECUTE FUNCTION ventas_cargadas_hija_en_la_transaccion_de_su_cabecera();
CREATE TRIGGER importe_cargado_cabecera BEFORE INSERT ON importe_por_alicuota_de_venta_cargada FOR EACH ROW EXECUTE FUNCTION ventas_cargadas_hija_en_la_transaccion_de_su_cabecera();

-- Solo inserción (y sin truncar): líneas e importes. Sin borrar ni vaciar: todo lo demás.
CREATE TRIGGER nipe_corregible BEFORE UPDATE ON numero_inicial_de_punto_externo FOR EACH ROW EXECUTE FUNCTION ventas_cargadas_numero_inicial_corregible();
CREATE TRIGGER nipe_version BEFORE UPDATE ON numero_inicial_de_punto_externo FOR EACH ROW EXECUTE FUNCTION fijar_version_y_fecha();
CREATE TRIGGER lvc_solo_insercion BEFORE UPDATE OR DELETE ON linea_de_venta_cargada FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER ipavc_solo_insercion BEFORE UPDATE OR DELETE ON importe_por_alicuota_de_venta_cargada FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER lvc_sin_truncate BEFORE TRUNCATE ON linea_de_venta_cargada FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER ipavc_sin_truncate BEFORE TRUNCATE ON importe_por_alicuota_de_venta_cargada FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
DO $$
DECLARE
  v_tabla text;
BEGIN
  FOREACH v_tabla IN ARRAY ARRAY['punto_de_venta_externo', 'numero_inicial_de_punto_externo', 'concepto_de_venta_cargada', 'importacion_de_comprobantes', 'comprobante_de_venta_cargado'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE DELETE ON %I FOR EACH ROW EXECUTE FUNCTION sin_borrado()', v_tabla || '_sin_borrado', v_tabla);
    EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado()', v_tabla || '_sin_truncate', v_tabla);
  END LOOP;
END
$$;

-- ================================================================================================
-- Privilegios y RLS (los de 0037: INSERT y UPDATE por columna, una política por comando, sin DELETE)
-- ================================================================================================
REVOKE ALL ON punto_de_venta_externo, numero_inicial_de_punto_externo, concepto_de_venta_cargada, importacion_de_comprobantes, comprobante_de_venta_cargado,
  linea_de_venta_cargada, importe_por_alicuota_de_venta_cargada FROM PUBLIC;
GRANT SELECT ON punto_de_venta_externo, numero_inicial_de_punto_externo, concepto_de_venta_cargada, importacion_de_comprobantes, comprobante_de_venta_cargado,
  linea_de_venta_cargada, importe_por_alicuota_de_venta_cargada TO pedernal_app;
GRANT INSERT (id, empresa_id, emisor_id, sucursal_id, numero, clave_idempotencia, creado_por) ON punto_de_venta_externo TO pedernal_app;
GRANT UPDATE (estado, desactivado_por, desactivado_en, reactivado_por, reactivado_en) ON punto_de_venta_externo TO pedernal_app;
GRANT INSERT (empresa_id, punto_id, tipo, numero) ON numero_inicial_de_punto_externo TO pedernal_app;
GRANT UPDATE (numero) ON numero_inicial_de_punto_externo TO pedernal_app;
GRANT INSERT (id, empresa_id, nombre, nombre_clave, alicuota_por_defecto, clave_idempotencia, creado_por) ON concepto_de_venta_cargada TO pedernal_app;
GRANT UPDATE (activo) ON concepto_de_venta_cargada TO pedernal_app;
GRANT INSERT (id, empresa_id, sha256, cantidad_nuevas, cantidad_ya_cargadas, cantidad_con_problemas, subida_por) ON importacion_de_comprobantes TO pedernal_app;
GRANT UPDATE (estado, clave_de_confirmacion) ON importacion_de_comprobantes TO pedernal_app;
GRANT INSERT (id, empresa_id, punto_de_venta_externo_id, sucursal_id, clase, tipo, numero, fecha_del_comprobante, fecha_de_servicio_desde, fecha_de_servicio_hasta,
  fecha_de_vencimiento_de_pago, cliente_id, receptor_documento, receptor_nombre, factura_asociada_id, reemplaza_a, neto_gravado, no_gravado, exento, iva, total,
  medio_de_pago_id, a_cuenta, referencia, cae, cae_vencimiento, origen, importacion_id, fila_de_importacion, estado, clave_idempotencia, huella, registrado_por)
  ON comprobante_de_venta_cargado TO pedernal_app;
GRANT UPDATE (estado, neto_gravado, no_gravado, exento, iva, medio_de_pago_id, a_cuenta, completado_por, completado_en, anulado_por, anulado_en, motivo_de_anulacion) ON comprobante_de_venta_cargado TO pedernal_app;
GRANT INSERT (empresa_id, comprobante_id, numero, concepto_id, concepto_nombre, alicuota, neto, iva) ON linea_de_venta_cargada TO pedernal_app;
GRANT INSERT (empresa_id, comprobante_id, alicuota, neto, iva) ON importe_por_alicuota_de_venta_cargada TO pedernal_app;

DO $$
DECLARE
  v_tabla text;
BEGIN
  FOREACH v_tabla IN ARRAY ARRAY['punto_de_venta_externo', 'numero_inicial_de_punto_externo', 'concepto_de_venta_cargada', 'importacion_de_comprobantes',
      'comprobante_de_venta_cargado', 'linea_de_venta_cargada', 'importe_por_alicuota_de_venta_cargada'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', v_tabla);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', v_tabla);
    EXECUTE format('CREATE POLICY %I ON %I FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()))', v_tabla || '_app_leer', v_tabla);
    -- El alta ata el «quién» a la persona del contexto firmado (COM-17): ningún alta «a nombre de otro».
    EXECUTE format('CREATE POLICY %I ON %I FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id)%s)',
      v_tabla || '_app_alta', v_tabla,
      CASE v_tabla
        WHEN 'comprobante_de_venta_cargado' THEN ' AND registrado_por = (SELECT app_persona_id())'
        WHEN 'punto_de_venta_externo' THEN ' AND creado_por = (SELECT app_persona_id())'
        WHEN 'concepto_de_venta_cargada' THEN ' AND creado_por = (SELECT app_persona_id())'
        WHEN 'importacion_de_comprobantes' THEN ' AND subida_por = (SELECT app_persona_id())'
        ELSE '' END);
    IF v_tabla IN ('punto_de_venta_externo', 'numero_inicial_de_punto_externo', 'concepto_de_venta_cargada', 'importacion_de_comprobantes', 'comprobante_de_venta_cargado') THEN
      EXECUTE format('CREATE POLICY %I ON %I FOR UPDATE TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
        WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))', v_tabla || '_app_cambiar', v_tabla);
    END IF;
  END LOOP;
END
$$;

-- Fuera de esta migración (se hace en el código, no en la base): los permisos ventas_cargadas.* (módulo, catálogo y listas exactas), el control «emitido o externo»
-- en el alta del punto (§9r: solo cuenta puntos del sistema ACTIVOS; sin disparador del lado de fiscal), la letra permitida por la condición del emisor a la fecha
-- y el control fino de «A discrimina IVA / B y C con total» con la primitiva comprobante-fiscal.
