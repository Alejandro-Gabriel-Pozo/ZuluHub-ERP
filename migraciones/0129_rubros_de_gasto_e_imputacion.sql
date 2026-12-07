-- 0129_rubros_de_gasto_e_imputacion: la base de «Gastos y compra de servicios» (Compras, tramo GS-1): los rubros de gasto por empresa, la naturaleza (MERCADERIA o GASTO) y el período de IVA del
-- comprobante del proveedor, el rubro (`concepto_id`) del renglón y la imputación del comprobante por sucursal (porcentajes que suman 100,00).
-- ADITIVA y compatible hacia atrás: dos tablas nuevas, tres columnas con valor por defecto seguro (todo lo ya cargado queda MERCADERIA, sin período y sin rubro) y UNA restricción ampliada
-- (`cp_nivel_ck` de `comprobante_de_proveedor` acepta además el sello `GASTO`: acepta todo lo que ya aceptaba). Ningún dato existente cambia y ningún código existente se rompe.
-- Diseño: `11-especificaciones/compras-gastos-y-servicios-diseno-2026-12-03.md` (Pedernal-docs, §0 bis, §2.3, §3). Decisiones del dueño del 03/12/2026 (mensaje relayado por el orquestador).
--
-- Reglas (las de 0037, 0065, 0111 y 0126):
--  * Nace en forma final. Ninguna función SECURITY DEFINER; toda función fija `search_path` y nace sin EXECUTE para PUBLIC.
--  * Nadie recibe DELETE ni TRUNCATE (los disparadores lo frenan aun al dueño): un rubro se desactiva, la imputación es de solo inserción.
--  * RLS activa y FORZADA; una política por comando. Toda única lleva `empresa_id` y toda clave foránea entre tablas de empresa es COMPUESTA.
--  * PRIVILEGIOS MÍNIMOS: el rol de la aplicación recibe SELECT de lo nuevo y, por columna, INSERT/UPDATE solo de lo que escribe GS-1 (los rubros: alta y desactivar). NO recibe INSERT de
--    `naturaleza`, `periodo` ni `concepto_id` ni de la imputación: nada de GS-1 los escribe, así que hasta que GS-2 (registrar un gasto) los otorgue, ni el código nuevo ni el viejo pueden
--    crear un GASTO. La migración de GS-2 suma esos GRANT con su caso de uso. Los disparadores y las restricciones se prueban con el rol dueño.
--  * Dinero: no hay importes; los porcentajes son `numeric(5,2)` exactos. Fechas: `periodo` es el primer día del mes (fecha civil de la empresa, sin hora ni zona: el período de IVA es un mes).
--  * Reversión aparte y revisada: `migraciones/reversiones/0129_revertir_rubros_de_gasto_e_imputacion.sql`. FRENA si hay gastos, imputaciones o rubros (el dinero y el histórico no se pierden en silencio).
--  * DEPENDE de 0001, 0005 (sucursal), 0007, 0025 (`texto_de_catalogo_valido`), 0037 (comprobante y renglón de compras) y 0065 (`producto_id` del renglón); se comprueba al empezar.
--
-- Decisiones de diseño (las prueba `test/integracion/compras-rubros-e-imputacion-migracion.test.ts`):
--  R1. Un rubro es único por (empresa, nombre_clave): la CLAVE (nombre en minúsculas y NFC) la deriva la aplicación y la guarda la base. Dos altas simultáneas del mismo rubro: gana una y la otra
--      recibe `rubro_de_gasto_nombre_uk`. Lista plana, no deduce IVA, nace VACÍA (no se siembran rubros). El `codigo_contable` es texto libre opcional, sin validar contra ningún plan de cuentas.
--  R2. Lo que identifica a un rubro (nombre, clave, código contable, quién lo creó) no cambia nunca; solo se desactiva. Un rubro desactivado no entra en un renglón nuevo (`linea_de_comprobante_rubro_inactivo`,
--      con el rubro tomado FOR SHARE: desactivarlo y usarlo a la vez se serializan, una de las dos gana y nunca queda un renglón con un rubro inactivo).
--  G1. Un comprobante de naturaleza GASTO lleva el sello de nivel GASTO (`cp_naturaleza_nivel_ck`: un gasto no entra por ningún nivel de ingreso de mercadería). El sello GASTO solo lo llevan un gasto y las
--      NOTAS (de crédito o de débito) de una factura de gasto, que heredan el sello de su factura como ya hacen con el nivel (`cp_nivel_gasto_ck`; la nota de un gasto sigue su camino actual, vinculada a la
--      factura). Un GASTO es una FACTURA con tipo, punto de venta, número, fecha y CUIT del proveedor (entra al Libro IVA Compras, decisión D1 del dueño: `cp_gasto_completo_ck`).
--  G2. Coherencia diferida (`compras_gasto_coherente`, al confirmar la transacción): un GASTO tiene al menos un renglón, TODOS con rubro, y al menos una fila de imputación; una MERCADERIA no tiene renglones con
--      rubro ni imputación. Con rubro, el renglón no lleva producto ni recepción (`linea_de_comprobante_concepto_ck`).
--  G3. La imputación es POR COMPROBANTE (decisión del dueño, 03/12): una fila por sucursal (o `sucursal_id` NULL = «sin sucursal», administración central), única por (comprobante, sucursal) con NULL
--      contando como un valor (`NULLS NOT DISTINCT`), porcentaje de dos decimales mayor que cero, y la suma por comprobante es EXACTAMENTE 100,00 (`imputacion_de_comprobante_no_suma_cien`, disparador diferido).
--      Es solo inserción y solo entra en la transacción de su comprobante. No cambia el asiento de IVA ni el cargo del libro: es solo la imputación del gasto.
--  G4. `cp_nivel_ck` se AMPLÍA con 'GASTO'. Los demás sellos de nivel (`conciliacion.nivel`, `recepcion.nivel`, `configuracion_de_compras.nivel`) NO cambian: un GASTO no tiene recepción ni conciliación ni
--      nivel de operación configurable. Ninguna función ni disparador de 0063, 0066, 0067, 0111 ni 0112 lee `comprobante_de_proveedor.nivel` (verificado al escribir esta migración).

DO $$
BEGIN
  IF to_regclass('public.comprobante_de_proveedor') IS NULL OR to_regclass('public.linea_de_comprobante') IS NULL OR to_regclass('public.sucursal') IS NULL
     OR to_regclass('public.persona') IS NULL
     OR to_regprocedure('public.fijar_version_y_fecha()') IS NULL OR to_regprocedure('public.sin_borrado()') IS NULL OR to_regprocedure('public.solo_insercion()') IS NULL
     OR to_regprocedure('public.empresa_operable(uuid)') IS NULL OR to_regprocedure('public.app_empresa_id()') IS NULL OR to_regprocedure('public.app_persona_id()') IS NULL
     OR to_regprocedure('public.texto_de_catalogo_valido(text, integer)') IS NULL
     OR to_regprocedure('public.compras_hija_en_la_transaccion_de_su_cabecera()') IS NULL THEN
    RAISE EXCEPTION 'los rubros de gasto y la imputación requieren 0001, 0005, 0007, 0025 y 0037 aplicadas antes (faltan el comprobante del proveedor o las funciones base)'
      USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'linea_de_comprobante' AND column_name = 'producto_id') THEN
    RAISE EXCEPTION 'los rubros de gasto requieren 0065 aplicada antes (falta linea_de_comprobante.producto_id)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.rubro_de_gasto') IS NOT NULL OR to_regclass('public.imputacion_de_comprobante') IS NOT NULL THEN
    RAISE EXCEPTION 'los rubros de gasto nacen en 0129: rubro_de_gasto o imputacion_de_comprobante ya existen (alguien las creó a mano); hay que revisarlas antes de migrar'
      USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'comprobante_de_proveedor' AND column_name IN ('naturaleza', 'periodo'))
     OR EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'linea_de_comprobante' AND column_name = 'concepto_id') THEN
    RAISE EXCEPTION '0129: naturaleza, periodo o concepto_id ya existen; esta migración solo agrega objetos nuevos' USING ERRCODE = '55000';
  END IF;
END
$$;

-- ================================================================================================
-- Rubro de gasto
-- ================================================================================================
CREATE TABLE rubro_de_gasto (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id      uuid NOT NULL REFERENCES empresa (id),
  nombre          text NOT NULL CONSTRAINT rubro_de_gasto_nombre_ck CHECK (texto_de_catalogo_valido(nombre, 80)),
  nombre_clave    text NOT NULL CONSTRAINT rubro_de_gasto_nombre_clave_ck CHECK (nombre_clave = lower(nombre_clave) AND char_length(nombre_clave) BETWEEN 1 AND 80),
  codigo_contable text CONSTRAINT rubro_de_gasto_codigo_ck CHECK (codigo_contable IS NULL OR texto_de_catalogo_valido(codigo_contable, 40)),
  activo          boolean NOT NULL DEFAULT true,
  creado_por      uuid NOT NULL REFERENCES persona (id),
  creado_en       timestamptz NOT NULL DEFAULT now(),
  actualizado_en  timestamptz NOT NULL DEFAULT now(),
  version         integer NOT NULL DEFAULT 1,
  CONSTRAINT rubro_de_gasto_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT rubro_de_gasto_nombre_uk UNIQUE (empresa_id, nombre_clave)
);

-- ================================================================================================
-- Comprobante del proveedor: naturaleza, período y sello de nivel; renglón: rubro
-- ================================================================================================
ALTER TABLE comprobante_de_proveedor ADD COLUMN naturaleza text NOT NULL DEFAULT 'MERCADERIA'
  CONSTRAINT cp_naturaleza_ck CHECK (naturaleza IN ('MERCADERIA', 'GASTO'));
ALTER TABLE comprobante_de_proveedor ADD COLUMN periodo date
  CONSTRAINT cp_periodo_ck CHECK (periodo IS NULL OR periodo = date_trunc('month', periodo)::date);

-- Se AMPLÍA la restricción del sello de nivel (la única existente que esta migración toca): acepta lo mismo de antes y además GASTO.
ALTER TABLE comprobante_de_proveedor DROP CONSTRAINT cp_nivel_ck;
ALTER TABLE comprobante_de_proveedor ADD CONSTRAINT cp_nivel_ck
  CHECK (nivel IN ('COMPRA_SIMPLE', 'CON_COMPROBANTE', 'RECEPCION_SEPARADA', 'TRES_VIAS', 'GASTO'));
ALTER TABLE comprobante_de_proveedor ADD CONSTRAINT cp_naturaleza_nivel_ck CHECK (naturaleza <> 'GASTO' OR nivel = 'GASTO');
ALTER TABLE comprobante_de_proveedor ADD CONSTRAINT cp_nivel_gasto_ck CHECK (nivel <> 'GASTO' OR naturaleza = 'GASTO' OR clase IN ('NOTA_DE_CREDITO', 'NOTA_DE_DEBITO'));
ALTER TABLE comprobante_de_proveedor ADD CONSTRAINT cp_gasto_completo_ck CHECK (naturaleza <> 'GASTO' OR (clase = 'FACTURA' AND proveedor_cuit IS NOT NULL));

ALTER TABLE linea_de_comprobante ADD COLUMN concepto_id uuid;
ALTER TABLE linea_de_comprobante ADD CONSTRAINT linea_de_comprobante_concepto_fkey
  FOREIGN KEY (concepto_id, empresa_id) REFERENCES rubro_de_gasto (id, empresa_id);
ALTER TABLE linea_de_comprobante ADD CONSTRAINT linea_de_comprobante_concepto_ck
  CHECK (concepto_id IS NULL OR (producto_id IS NULL AND recepcion_id IS NULL));
CREATE INDEX linea_de_comprobante_concepto_ix ON linea_de_comprobante (empresa_id, concepto_id) WHERE concepto_id IS NOT NULL;

-- ================================================================================================
-- Imputación del comprobante por sucursal (solo inserción)
-- ================================================================================================
CREATE TABLE imputacion_de_comprobante (
  empresa_id     uuid NOT NULL REFERENCES empresa (id),
  comprobante_id uuid NOT NULL,
  numero         integer NOT NULL CONSTRAINT imputacion_de_comprobante_numero_ck CHECK (numero >= 1),
  sucursal_id    uuid,
  porcentaje     numeric(5,2) NOT NULL CONSTRAINT imputacion_de_comprobante_porcentaje_ck CHECK (porcentaje > 0 AND porcentaje <= 100),
  registrado_en  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT imputacion_de_comprobante_pkey PRIMARY KEY (empresa_id, comprobante_id, numero),
  CONSTRAINT imputacion_de_comprobante_sucursal_uk UNIQUE NULLS NOT DISTINCT (empresa_id, comprobante_id, sucursal_id),
  CONSTRAINT imputacion_de_comprobante_comprobante_fkey FOREIGN KEY (comprobante_id, empresa_id) REFERENCES comprobante_de_proveedor (id, empresa_id),
  CONSTRAINT imputacion_de_comprobante_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES sucursal (id, empresa_id)
);
CREATE INDEX imputacion_de_comprobante_sucursal_ix ON imputacion_de_comprobante (empresa_id, sucursal_id);

-- ================================================================================================
-- Disparadores: invariantes que la base impone aunque el código se olvide
-- ================================================================================================
-- Lo que identifica a un rubro no cambia: solo se desactiva (R2). `_cambio` corre antes que `_version` (orden alfabético).
CREATE FUNCTION rubro_de_gasto_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.nombre IS DISTINCT FROM OLD.nombre
     OR NEW.nombre_clave IS DISTINCT FROM OLD.nombre_clave OR NEW.codigo_contable IS DISTINCT FROM OLD.codigo_contable
     OR NEW.creado_por IS DISTINCT FROM OLD.creado_por OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'lo que identifica a un rubro de gasto no cambia: solo se desactiva'
      USING ERRCODE = '23514', CONSTRAINT = 'rubro_de_gasto_identidad_inmutable';
  END IF;
  RETURN NEW;
END
$$;

-- Un renglón nuevo no entra con un rubro desactivado. El rubro se toma FOR SHARE: desactivar (UPDATE) y usarlo a la vez se serializan.
CREATE FUNCTION linea_de_comprobante_rubro_activo() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_activo boolean;
BEGIN
  IF NEW.concepto_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT r.activo INTO v_activo FROM public.rubro_de_gasto r WHERE r.id = NEW.concepto_id AND r.empresa_id = NEW.empresa_id FOR SHARE;
  IF NOT FOUND THEN
    RETURN NEW;                                     -- no existe (o es de otra empresa): lo rechaza la clave foránea compuesta
  END IF;
  IF v_activo IS NOT TRUE THEN
    RAISE EXCEPTION 'un renglón nuevo no puede llevar un rubro de gasto desactivado'
      USING ERRCODE = '23514', CONSTRAINT = 'linea_de_comprobante_rubro_inactivo';
  END IF;
  RETURN NEW;
END
$$;

-- La naturaleza del comprobante y la de sus renglones coinciden (G2). Corre al confirmar la transacción, desde el comprobante, desde cada renglón con rubro y desde cada fila de imputación.
CREATE FUNCTION compras_gasto_coherente() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_comprobante uuid := (to_jsonb(NEW) ->> TG_ARGV[0])::uuid;
  v_naturaleza text;
  v_renglones bigint;
  v_con_rubro bigint;
  v_imputaciones bigint;
BEGIN
  SELECT c.naturaleza INTO v_naturaleza FROM public.comprobante_de_proveedor c WHERE c.id = v_comprobante AND c.empresa_id = NEW.empresa_id;
  IF NOT FOUND THEN
    RETURN NULL;                                    -- lo rechaza la clave foránea
  END IF;
  SELECT count(*), count(*) FILTER (WHERE l.concepto_id IS NOT NULL) INTO v_renglones, v_con_rubro
    FROM public.linea_de_comprobante l WHERE l.empresa_id = NEW.empresa_id AND l.comprobante_id = v_comprobante;
  SELECT count(*) INTO v_imputaciones
    FROM public.imputacion_de_comprobante i WHERE i.empresa_id = NEW.empresa_id AND i.comprobante_id = v_comprobante;
  IF v_naturaleza = 'GASTO' THEN
    IF v_renglones = 0 OR v_con_rubro <> v_renglones THEN
      RAISE EXCEPTION 'un gasto tiene al menos un renglón y todos sus renglones llevan rubro'
        USING ERRCODE = '23514', CONSTRAINT = 'cp_gasto_renglones_sin_rubro';
    END IF;
    IF v_imputaciones = 0 THEN
      RAISE EXCEPTION 'un gasto lleva su imputación por sucursal'
        USING ERRCODE = '23514', CONSTRAINT = 'cp_gasto_sin_imputacion';
    END IF;
  ELSE
    IF v_con_rubro > 0 THEN
      RAISE EXCEPTION 'un renglón con rubro solo existe en un gasto'
        USING ERRCODE = '23514', CONSTRAINT = 'cp_mercaderia_con_rubro';
    END IF;
    IF v_imputaciones > 0 THEN
      RAISE EXCEPTION 'la imputación por sucursal solo existe en un gasto'
        USING ERRCODE = '23514', CONSTRAINT = 'cp_mercaderia_con_imputacion';
    END IF;
  END IF;
  RETURN NULL;
END
$$;

-- Los porcentajes del comprobante suman EXACTO 100,00 (G3), al confirmar la transacción.
CREATE FUNCTION imputacion_de_comprobante_suma_cien() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_suma numeric;
BEGIN
  SELECT coalesce(sum(i.porcentaje), 0) INTO v_suma
    FROM public.imputacion_de_comprobante i WHERE i.empresa_id = NEW.empresa_id AND i.comprobante_id = NEW.comprobante_id;
  IF v_suma <> 100.00 THEN
    RAISE EXCEPTION 'los porcentajes de la imputación suman % y tienen que sumar 100,00', v_suma
      USING ERRCODE = '23514', CONSTRAINT = 'imputacion_de_comprobante_no_suma_cien';
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER rubro_de_gasto_cambio BEFORE UPDATE ON rubro_de_gasto
  FOR EACH ROW EXECUTE FUNCTION rubro_de_gasto_validar();
CREATE TRIGGER rubro_de_gasto_version BEFORE UPDATE ON rubro_de_gasto
  FOR EACH ROW EXECUTE FUNCTION fijar_version_y_fecha();
CREATE TRIGGER rubro_de_gasto_sin_borrado BEFORE DELETE ON rubro_de_gasto
  FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER rubro_de_gasto_sin_truncate BEFORE TRUNCATE ON rubro_de_gasto
  FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

CREATE TRIGGER linea_de_comprobante_rubro BEFORE INSERT ON linea_de_comprobante
  FOR EACH ROW EXECUTE FUNCTION linea_de_comprobante_rubro_activo();
CREATE CONSTRAINT TRIGGER comprobante_gasto_coherente AFTER INSERT ON comprobante_de_proveedor
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION compras_gasto_coherente('id');
CREATE CONSTRAINT TRIGGER linea_de_comprobante_gasto_coherente AFTER INSERT ON linea_de_comprobante
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.concepto_id IS NOT NULL) EXECUTE FUNCTION compras_gasto_coherente('comprobante_id');
CREATE CONSTRAINT TRIGGER imputacion_de_comprobante_gasto_coherente AFTER INSERT ON imputacion_de_comprobante
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION compras_gasto_coherente('comprobante_id');
CREATE CONSTRAINT TRIGGER imputacion_de_comprobante_cuadre AFTER INSERT ON imputacion_de_comprobante
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION imputacion_de_comprobante_suma_cien();

CREATE TRIGGER imputacion_de_comprobante_cabecera BEFORE INSERT ON imputacion_de_comprobante
  FOR EACH ROW EXECUTE FUNCTION compras_hija_en_la_transaccion_de_su_cabecera('comprobante_de_proveedor', 'comprobante_id');
CREATE TRIGGER imputacion_de_comprobante_solo_insercion BEFORE UPDATE OR DELETE ON imputacion_de_comprobante
  FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER imputacion_de_comprobante_sin_truncate BEFORE TRUNCATE ON imputacion_de_comprobante
  FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

-- ================================================================================================
-- Privilegios y RLS
-- ================================================================================================
REVOKE ALL ON rubro_de_gasto, imputacion_de_comprobante FROM PUBLIC;
REVOKE ALL ON FUNCTION rubro_de_gasto_validar(), linea_de_comprobante_rubro_activo(), compras_gasto_coherente(), imputacion_de_comprobante_suma_cien() FROM PUBLIC;

GRANT SELECT ON rubro_de_gasto, imputacion_de_comprobante TO pedernal_app;
GRANT INSERT (id, empresa_id, nombre, nombre_clave, codigo_contable, creado_por) ON rubro_de_gasto TO pedernal_app;
GRANT UPDATE (activo) ON rubro_de_gasto TO pedernal_app;
-- Sin INSERT de naturaleza, periodo, concepto_id ni de la imputación: los otorga la migración de GS-2 (ver arriba).

ALTER TABLE rubro_de_gasto ENABLE ROW LEVEL SECURITY;
ALTER TABLE rubro_de_gasto FORCE ROW LEVEL SECURITY;
ALTER TABLE imputacion_de_comprobante ENABLE ROW LEVEL SECURITY;
ALTER TABLE imputacion_de_comprobante FORCE ROW LEVEL SECURITY;

CREATE POLICY rubro_de_gasto_app_leer ON rubro_de_gasto FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY rubro_de_gasto_app_alta ON rubro_de_gasto FOR INSERT TO pedernal_app
  WITH CHECK (
    empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id)
    AND creado_por IS NOT DISTINCT FROM (SELECT app_persona_id())
  );
CREATE POLICY rubro_de_gasto_app_cambiar ON rubro_de_gasto FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));

CREATE POLICY imputacion_de_comprobante_app_leer ON imputacion_de_comprobante FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY imputacion_de_comprobante_app_alta ON imputacion_de_comprobante FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
