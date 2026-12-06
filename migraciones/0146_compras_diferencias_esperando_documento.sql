-- 0146_compras_diferencias_esperando_documento: la diferencia de la conciliación que espera un documento (PR-COM-DIF, DIF-1; M-18; DEC-COM-172; respuestas del dueño del 05 y 06/12/2026).
-- Corregida el 06/12/2026 (dueño, DEC-COM-064; la 0146 todavía no está aplicada en ninguna base): lo cubierto por un vínculo es SIEMPRE mayor que cero, el sentido (a favor / en contra) lo da la CLASE del documento y una
-- diferencia sin importe no pide documento (se acepta o la corrige el proveedor).
-- Estado nuevo ESPERANDO_DOCUMENTO: «Pedir nota de crédito», «Pedir nota de débito», «Devolver mercadería» y «Factura complementaria» la dejan ahí; pasa a RESUELTA solo cuando lo que se VINCULA cubre su importe.
-- Varios documentos por diferencia, cada uno con su importe cubierto (centavos enteros); un documento no cubre más que su importe sumando TODAS las diferencias que resuelve; si el documento (o la diferencia) se anula,
-- los vínculos se deshacen CON RASTRO (no se borran) y la diferencia vuelve sola a ESPERANDO_DOCUMENTO (la anulada se queda anulada y devuelve la capacidad al documento).
-- NO es «solo agrega»: reescribe dos CHECK y el disparador de `0067` (diferencia_estado_ck, diferencia_resolucion_estado_ck, compras_diferencia_cambia) y agrega columnas y disparadores a tablas existentes. Es REVERSIBLE sin borrar nada
-- (migraciones/reversiones/0146_revertir_compras_diferencias_esperando_documento.sql: respalda lo pedido, renombra en vez de borrar y esta misma migración vuelve a su lugar lo renombrado si se reaplica).
-- Hoy hay 0 diferencias cargadas; con filas, `base_de_comparacion` se completa desde la factura de origen (frena si algún IVA tiene crédito parcial: no puede darse).
-- Sin SECURITY DEFINER; search_path fijo; nadie recibe DELETE ni TRUNCATE; INSERT y UPDATE por columna; RLS activa y forzada; FK compuestas con la empresa.
-- ORDEN ÚNICO DE CERRADURAS en todos los caminos: documento (FOR SHARE o su propio UPDATE) → diferencia (FOR UPDATE, por id) → cobertura (por id). Una anulación que ya tiene la diferencia no toma el documento: el orden es siempre una subsecuencia.
-- DEPENDE de 0037, 0066, 0067 y 0084.

DO $$
BEGIN
  IF to_regclass('public.diferencia_de_compra') IS NULL OR to_regclass('public.devolucion_a_proveedor') IS NULL OR to_regclass('public.asignacion_de_conciliacion') IS NULL THEN
    RAISE EXCEPTION 'las diferencias esperando documento requieren 0037, 0067 y 0084 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  -- Con filas cargadas, el relleno y la reaplicación necesitan ver TODAS las filas: con la RLS forzada un rol que no la evade (ni superusuario ni BYPASSRLS) no vería ninguna y no
  -- tocaría nada en silencio. Se detecta si hay filas con una validación de CHECK, que recorre la tabla entera sin pasar por la RLS; el rol que migra también tiene que ser dueño de
  -- `diferencia_de_compra` (ALTER TABLE … DISABLE TRIGGER).
  BEGIN
    ALTER TABLE public.diferencia_de_compra ADD CONSTRAINT zz_0146_sin_filas CHECK (false) NOT VALID;
    ALTER TABLE public.diferencia_de_compra VALIDATE CONSTRAINT zz_0146_sin_filas;
    ALTER TABLE public.diferencia_de_compra DROP CONSTRAINT zz_0146_sin_filas;
  EXCEPTION WHEN check_violation THEN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
      RAISE EXCEPTION 'hay diferencias cargadas y el rol que migra no evade RLS (superusuario o BYPASSRLS): no vería las filas y no las completaría' USING ERRCODE = '55000';
    END IF;
  END;
  IF EXISTS (SELECT 1 FROM public.diferencia_de_compra d JOIN public.comprobante_de_proveedor c ON c.id = d.comprobante_id AND c.empresa_id = d.empresa_id
              WHERE c.credito_fiscal_computable <> 0 AND c.credito_fiscal_computable <> c.iva) THEN
    RAISE EXCEPTION 'hay diferencias de una factura con crédito fiscal parcial: la base de comparación no se puede fijar sin decidirlo' USING ERRCODE = '55000';
  END IF;
END
$$;

-- ================================================================================================
-- 1. La diferencia: estado nuevo, quién y cuándo pidió el documento, y la base con la que se compara
-- ================================================================================================
DO $$
BEGIN
  -- Si se reaplica después de la reversión, las columnas renombradas vuelven a su lugar (con su contenido).
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'diferencia_de_compra' AND column_name = 'base_de_comparacion_revertida') THEN
    ALTER TABLE public.diferencia_de_compra RENAME COLUMN base_de_comparacion_revertida TO base_de_comparacion;
    ALTER TABLE public.diferencia_de_compra RENAME COLUMN pedida_por_revertida TO pedida_por;
    ALTER TABLE public.diferencia_de_compra RENAME COLUMN pedida_en_revertida TO pedida_en;
  ELSE
    ALTER TABLE public.diferencia_de_compra ADD COLUMN pedida_por uuid REFERENCES public.persona (id);
    ALTER TABLE public.diferencia_de_compra ADD COLUMN pedida_en timestamptz;
    ALTER TABLE public.diferencia_de_compra ADD COLUMN base_de_comparacion text;
  END IF;
END
$$;

-- Las filas que ya existían toman la base de su factura de origen (la base de datos la calcula; la aplicación no la manda). El disparador de cambios no deja tocar otra cosa que la resolución: se pausa solo para esto.
ALTER TABLE diferencia_de_compra DISABLE TRIGGER diferencia_1_cambia;
UPDATE diferencia_de_compra d
   SET base_de_comparacion = CASE WHEN c.iva > 0 AND c.credito_fiscal_computable = 0 THEN 'TOTAL' ELSE 'NETO' END
  FROM comprobante_de_proveedor c
 WHERE c.id = d.comprobante_id AND c.empresa_id = d.empresa_id AND d.base_de_comparacion IS NULL;
ALTER TABLE diferencia_de_compra ENABLE TRIGGER diferencia_1_cambia;
ALTER TABLE diferencia_de_compra ALTER COLUMN base_de_comparacion SET NOT NULL;

ALTER TABLE diferencia_de_compra DROP CONSTRAINT IF EXISTS diferencia_estado_ck;
ALTER TABLE diferencia_de_compra DROP CONSTRAINT IF EXISTS diferencia_resolucion_estado_ck;
ALTER TABLE diferencia_de_compra DROP CONSTRAINT IF EXISTS diferencia_base_ck;
ALTER TABLE diferencia_de_compra DROP CONSTRAINT IF EXISTS diferencia_pedida_ck;
ALTER TABLE diferencia_de_compra ADD CONSTRAINT diferencia_estado_ck CHECK (estado IN ('ABIERTA', 'ESPERANDO_DOCUMENTO', 'RESUELTA', 'ANULADA'));
ALTER TABLE diferencia_de_compra ADD CONSTRAINT diferencia_base_ck CHECK (base_de_comparacion IN ('NETO', 'TOTAL'));
ALTER TABLE diferencia_de_compra ADD CONSTRAINT diferencia_pedida_ck CHECK ((pedida_por IS NULL) = (pedida_en IS NULL));
-- Abierta = sin resolución ni pedido; esperando documento = una de las cuatro resoluciones con documento, su motivo y quién la pidió; resuelta = con resolución y momento;
-- salvo «dentro de tolerancia» toda resolución lleva motivo escrito.
ALTER TABLE diferencia_de_compra ADD CONSTRAINT diferencia_resolucion_estado_ck CHECK (
  (estado <> 'ABIERTA' OR (resolucion IS NULL AND resuelta_por IS NULL AND resuelta_en IS NULL AND pedida_por IS NULL))
  AND (estado <> 'ESPERANDO_DOCUMENTO' OR (resolucion IN ('NOTA_DE_CREDITO', 'NOTA_DE_DEBITO', 'DEVOLUCION', 'FACTURA_COMPLEMENTARIA') AND motivo IS NOT NULL
        AND pedida_por IS NOT NULL AND resuelta_por IS NULL AND resuelta_en IS NULL))
  AND (estado <> 'RESUELTA' OR (resolucion IS NOT NULL AND resuelta_en IS NOT NULL))
  AND (resolucion IS NULL OR resolucion = 'DENTRO_DE_TOLERANCIA' OR motivo IS NOT NULL));

-- La base con la que se compara la diferencia se fija UNA vez, al crearla, desde la factura que la originó: el IVA fue costo (IVA > 0 y sin crédito fiscal) ⇒ TOTAL; si no, NETO.
-- Una factura con crédito parcial (0 < crédito < IVA) no puede darse (el crédito es el IVA entero o cero): se rechaza en vez de caer en NETO en silencio.
CREATE OR REPLACE FUNCTION compras_diferencia_fija_la_base() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_iva numeric;
  v_credito numeric;
  v_base text;
BEGIN
  SELECT c.iva, c.credito_fiscal_computable INTO v_iva, v_credito FROM public.comprobante_de_proveedor c WHERE c.id = NEW.comprobante_id AND c.empresa_id = NEW.empresa_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'la factura de la diferencia no existe' USING ERRCODE = '23503', CONSTRAINT = 'diferencia_comprobante_fkey';
  END IF;
  IF v_credito <> 0 AND v_credito <> v_iva THEN
    RAISE EXCEPTION 'la factura tiene crédito fiscal parcial: no se puede fijar la base de comparación' USING ERRCODE = '23514', CONSTRAINT = 'diferencia_iva_parcial';
  END IF;
  v_base := CASE WHEN v_iva > 0 AND v_credito = 0 THEN 'TOTAL' ELSE 'NETO' END;
  IF NEW.base_de_comparacion IS NOT NULL AND NEW.base_de_comparacion <> v_base THEN
    RAISE EXCEPTION 'la base de comparación la fija la base de datos desde la factura de origen' USING ERRCODE = '23514', CONSTRAINT = 'diferencia_base_ck';
  END IF;
  NEW.base_de_comparacion := v_base;
  RETURN NEW;
END
$$;
DROP TRIGGER IF EXISTS diferencia_0_fija_la_base ON diferencia_de_compra;
CREATE TRIGGER diferencia_0_fija_la_base BEFORE INSERT ON diferencia_de_compra FOR EACH ROW EXECUTE FUNCTION compras_diferencia_fija_la_base();

-- ================================================================================================
-- 2. Los vínculos y la cobertura de cada documento
-- ================================================================================================
DO $$
BEGIN
  IF to_regclass('public.vinculo_de_diferencia_revertida') IS NOT NULL AND to_regclass('public.vinculo_de_diferencia') IS NULL THEN
    ALTER TABLE public.vinculo_de_diferencia_revertida RENAME TO vinculo_de_diferencia;
  END IF;
  IF to_regclass('public.cobertura_de_documento_revertida') IS NOT NULL AND to_regclass('public.cobertura_de_documento') IS NULL THEN
    ALTER TABLE public.cobertura_de_documento_revertida RENAME TO cobertura_de_documento;
  END IF;
END
$$;

-- Lo que un documento (o una línea de devolución) puede cubrir y lo que ya cubrió. Una fila por documento; la capacidad se copia al primer vínculo y no cambia; la base de comparación queda fijada por ese primer vínculo.
CREATE TABLE IF NOT EXISTS cobertura_de_documento (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id            uuid NOT NULL REFERENCES empresa (id),
  comprobante_id        uuid,
  devolucion_id         uuid,
  linea_de_devolucion   integer,
  base_de_comparacion   text CONSTRAINT cobertura_base_ck CHECK (base_de_comparacion IN ('NETO', 'TOTAL')),
  capacidad_en_centavos bigint CONSTRAINT cobertura_capacidad_ck CHECK (capacidad_en_centavos >= 0),
  cubierto_en_centavos  bigint CONSTRAINT cobertura_cubierto_ck CHECK (cubierto_en_centavos >= 0),
  capacidad_de_cantidad numeric(18,4) CONSTRAINT cobertura_capacidad_cantidad_ck CHECK (capacidad_de_cantidad > 0),
  cubierta_de_cantidad  numeric(18,4) CONSTRAINT cobertura_cubierta_cantidad_ck CHECK (cubierta_de_cantidad >= 0),
  creado_en             timestamptz NOT NULL DEFAULT now(),
  actualizado_en        timestamptz NOT NULL DEFAULT now(),
  version               integer NOT NULL DEFAULT 1,
  CONSTRAINT cobertura_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT cobertura_documento_uk UNIQUE NULLS NOT DISTINCT (empresa_id, comprobante_id, devolucion_id, linea_de_devolucion),
  CONSTRAINT cobertura_comprobante_fkey FOREIGN KEY (comprobante_id, empresa_id) REFERENCES comprobante_de_proveedor (id, empresa_id),
  CONSTRAINT cobertura_devolucion_fkey FOREIGN KEY (empresa_id, devolucion_id, linea_de_devolucion) REFERENCES linea_de_devolucion (empresa_id, devolucion_id, numero),
  CONSTRAINT cobertura_forma_ck CHECK (num_nonnulls(comprobante_id, devolucion_id) = 1 AND (devolucion_id IS NULL) = (linea_de_devolucion IS NULL)
    AND ((comprobante_id IS NOT NULL) = (base_de_comparacion IS NOT NULL AND capacidad_en_centavos IS NOT NULL AND cubierto_en_centavos IS NOT NULL))
    AND ((devolucion_id IS NOT NULL) = (capacidad_de_cantidad IS NOT NULL AND cubierta_de_cantidad IS NOT NULL))
    AND (comprobante_id IS NULL OR (capacidad_de_cantidad IS NULL AND cubierta_de_cantidad IS NULL))
    AND (devolucion_id IS NULL OR (base_de_comparacion IS NULL AND capacidad_en_centavos IS NULL AND cubierto_en_centavos IS NULL))),
  -- Lo que impide que un documento cubra más que su importe: ninguna combinación de vínculos, ni un INSERT directo, lo pasa.
  CONSTRAINT cobertura_tope_ck CHECK (cubierto_en_centavos <= capacidad_en_centavos AND cubierta_de_cantidad <= capacidad_de_cantidad));

-- Un vínculo: la diferencia que cubre (parte de su importe) con UN documento (o una línea de devolución). Se deshace marcándolo (`deshecho_*`), nunca se borra.
CREATE TABLE IF NOT EXISTS vinculo_de_diferencia (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id          uuid NOT NULL REFERENCES empresa (id),
  diferencia_id       uuid NOT NULL,
  comprobante_id      uuid,
  devolucion_id       uuid,
  linea_de_devolucion integer,
  importe_cubierto    bigint NOT NULL CONSTRAINT vinculo_importe_ck CHECK (importe_cubierto > 0),   -- centavos ARS, siempre mayor que cero: el sentido (a favor o en contra) lo da la CLASE del documento, no el signo (dueño, 06/12/2026)
  cantidad_cubierta   numeric(18,4) CONSTRAINT vinculo_cantidad_ck CHECK (cantidad_cubierta > 0),   -- solo devolución
  vinculado_por       uuid NOT NULL REFERENCES persona (id),
  vinculado_en        timestamptz NOT NULL DEFAULT now(),
  clave_idempotencia  text NOT NULL CONSTRAINT vinculo_clave_ck CHECK (clave_idempotencia ~ '^[A-Za-z0-9_-]{16,128}$'),
  huella              text NOT NULL CONSTRAINT vinculo_huella_ck CHECK (huella ~ '^[0-9a-f]{64}$'),
  deshecho_en         timestamptz,
  deshecho_por        uuid REFERENCES persona (id),
  motivo_de_deshecho  text CONSTRAINT vinculo_motivo_de_deshecho_ck CHECK (motivo_de_deshecho IN ('DOCUMENTO_ANULADO', 'DIFERENCIA_ANULADA')),
  actualizado_en      timestamptz NOT NULL DEFAULT now(),
  version             integer NOT NULL DEFAULT 1,
  CONSTRAINT vinculo_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT vinculo_clave_uk UNIQUE (empresa_id, clave_idempotencia),
  CONSTRAINT vinculo_diferencia_fkey FOREIGN KEY (diferencia_id, empresa_id) REFERENCES diferencia_de_compra (id, empresa_id),
  CONSTRAINT vinculo_comprobante_fkey FOREIGN KEY (comprobante_id, empresa_id) REFERENCES comprobante_de_proveedor (id, empresa_id),
  CONSTRAINT vinculo_devolucion_fkey FOREIGN KEY (empresa_id, devolucion_id, linea_de_devolucion) REFERENCES linea_de_devolucion (empresa_id, devolucion_id, numero),
  CONSTRAINT vinculo_forma_ck CHECK (num_nonnulls(comprobante_id, devolucion_id) = 1 AND (devolucion_id IS NULL) = (linea_de_devolucion IS NULL) AND (devolucion_id IS NOT NULL) = (cantidad_cubierta IS NOT NULL)),
  CONSTRAINT vinculo_deshecho_ck CHECK ((deshecho_en IS NULL) = (deshecho_por IS NULL) AND (deshecho_en IS NULL) = (motivo_de_deshecho IS NULL)));
CREATE UNIQUE INDEX IF NOT EXISTS vinculo_vivo_uk ON vinculo_de_diferencia (empresa_id, diferencia_id, coalesce(comprobante_id, devolucion_id), coalesce(linea_de_devolucion, 0)) WHERE deshecho_en IS NULL;
CREATE INDEX IF NOT EXISTS vinculo_diferencia_ix ON vinculo_de_diferencia (empresa_id, diferencia_id);
CREATE INDEX IF NOT EXISTS vinculo_comprobante_ix ON vinculo_de_diferencia (empresa_id, comprobante_id) WHERE comprobante_id IS NOT NULL AND deshecho_en IS NULL;
CREATE INDEX IF NOT EXISTS vinculo_devolucion_ix ON vinculo_de_diferencia (empresa_id, devolucion_id, linea_de_devolucion) WHERE devolucion_id IS NOT NULL AND deshecho_en IS NULL;

-- ------------------------------------------------------------------------------------------------
-- Cobertura: entra con la capacidad que le corresponde al documento (la base la recalcula: un INSERT directo con otra no pasa) y solo cambia lo cubierto.
-- ------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION compras_cobertura_alta_valida() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_esperada bigint;
  v_cantidad numeric;
BEGIN
  IF NEW.comprobante_id IS NOT NULL THEN
    SELECT round((c.neto_gravado + c.no_gravado + c.exento + CASE WHEN NEW.base_de_comparacion = 'TOTAL' THEN c.iva ELSE 0 END) * 100)::bigint INTO v_esperada
      FROM public.comprobante_de_proveedor c WHERE c.id = NEW.comprobante_id AND c.empresa_id = NEW.empresa_id;
    IF v_esperada IS NULL OR NEW.capacidad_en_centavos IS DISTINCT FROM v_esperada THEN
      RAISE EXCEPTION 'la capacidad del documento no es la que le corresponde' USING ERRCODE = '23514', CONSTRAINT = 'cobertura_capacidad_ck';
    END IF;
    IF NEW.cubierto_en_centavos <> 0 THEN
      RAISE EXCEPTION 'la cobertura entra vacía: lo cubierto lo suman los vínculos' USING ERRCODE = '23514', CONSTRAINT = 'cobertura_cubierto_ck';
    END IF;
  ELSE
    SELECT l.cantidad INTO v_cantidad FROM public.linea_de_devolucion l WHERE l.empresa_id = NEW.empresa_id AND l.devolucion_id = NEW.devolucion_id AND l.numero = NEW.linea_de_devolucion;
    IF v_cantidad IS NULL OR NEW.capacidad_de_cantidad IS DISTINCT FROM v_cantidad THEN
      RAISE EXCEPTION 'la capacidad de la línea de devolución no es la que le corresponde' USING ERRCODE = '23514', CONSTRAINT = 'cobertura_capacidad_cantidad_ck';
    END IF;
    IF NEW.cubierta_de_cantidad <> 0 THEN
      RAISE EXCEPTION 'la cobertura entra vacía: lo cubierto lo suman los vínculos' USING ERRCODE = '23514', CONSTRAINT = 'cobertura_cubierta_cantidad_ck';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION compras_cobertura_solo_cambia_lo_cubierto() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_libres text[] := ARRAY['cubierto_en_centavos', 'cubierta_de_cantidad', 'version', 'actualizado_en'];
BEGIN
  IF (to_jsonb(NEW) - v_libres) IS DISTINCT FROM (to_jsonb(OLD) - v_libres) THEN
    RAISE EXCEPTION 'de la cobertura de un documento solo cambia lo cubierto' USING ERRCODE = '23514', CONSTRAINT = 'cobertura_inmutable';
  END IF;
  RETURN NEW;
END
$$;

-- Lo cubierto siempre coincide con la suma de los vínculos vivos (se verifica al confirmar; mira la fila tal como quedó).
CREATE OR REPLACE FUNCTION compras_cobertura_coincide_con_los_vinculos() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  c record;
  v_importe bigint;
  v_cantidad numeric;
BEGIN
  SELECT * INTO c FROM public.cobertura_de_documento x WHERE x.id = NEW.id AND x.empresa_id = NEW.empresa_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  SELECT coalesce(sum(v.importe_cubierto), 0), coalesce(sum(v.cantidad_cubierta), 0) INTO v_importe, v_cantidad
    FROM public.vinculo_de_diferencia v
   WHERE v.empresa_id = c.empresa_id AND v.deshecho_en IS NULL
     AND v.comprobante_id IS NOT DISTINCT FROM c.comprobante_id AND v.devolucion_id IS NOT DISTINCT FROM c.devolucion_id AND v.linea_de_devolucion IS NOT DISTINCT FROM c.linea_de_devolucion;
  IF (c.comprobante_id IS NOT NULL AND c.cubierto_en_centavos <> v_importe) OR (c.devolucion_id IS NOT NULL AND c.cubierta_de_cantidad <> v_cantidad) THEN
    RAISE EXCEPTION 'lo cubierto del documento no coincide con la suma de sus vínculos vivos' USING ERRCODE = '23514', CONSTRAINT = 'cobertura_no_coincide';
  END IF;
  RETURN NULL;
END
$$;

DROP TRIGGER IF EXISTS cobertura_1_alta_valida ON cobertura_de_documento;
DROP TRIGGER IF EXISTS cobertura_2_solo_cambia_lo_cubierto ON cobertura_de_documento;
DROP TRIGGER IF EXISTS cobertura_3_version ON cobertura_de_documento;
DROP TRIGGER IF EXISTS cobertura_sin_borrado ON cobertura_de_documento;
DROP TRIGGER IF EXISTS cobertura_sin_truncate ON cobertura_de_documento;
DROP TRIGGER IF EXISTS cobertura_coincide ON cobertura_de_documento;
CREATE TRIGGER cobertura_1_alta_valida BEFORE INSERT ON cobertura_de_documento FOR EACH ROW EXECUTE FUNCTION compras_cobertura_alta_valida();
CREATE TRIGGER cobertura_2_solo_cambia_lo_cubierto BEFORE UPDATE ON cobertura_de_documento FOR EACH ROW EXECUTE FUNCTION compras_cobertura_solo_cambia_lo_cubierto();
CREATE TRIGGER cobertura_3_version BEFORE UPDATE ON cobertura_de_documento FOR EACH ROW EXECUTE FUNCTION fijar_version_y_fecha();
CREATE TRIGGER cobertura_sin_borrado BEFORE DELETE ON cobertura_de_documento FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER cobertura_sin_truncate BEFORE TRUNCATE ON cobertura_de_documento FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE CONSTRAINT TRIGGER cobertura_coincide AFTER INSERT OR UPDATE ON cobertura_de_documento DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION compras_cobertura_coincide_con_los_vinculos();

-- ------------------------------------------------------------------------------------------------
-- La diferencia: transiciones nuevas (reemplaza la función de 0067; mismos disparadores)
--   ABIERTA → ESPERANDO_DOCUMENTO | RESUELTA (aceptada o corregida por el proveedor) | ANULADA
--   ESPERANDO_DOCUMENTO → RESUELTA (solo si lo cubierto alcanza) | ANULADA; y cambiar lo pedido (sigue ESPERANDO) solo sin ningún vínculo vivo
--   RESUELTA → ANULADA; y RESUELTA → ESPERANDO_DOCUMENTO solo cuando era por documento y lo cubierto ya no alcanza (la deshace una anulación del documento)
-- ------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION compras_diferencia_cambia() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_libres text[] := ARRAY['estado', 'resolucion', 'motivo', 'resuelta_por', 'resuelta_en', 'pedida_por', 'pedida_en', 'version', 'actualizado_en'];
  v_con_documento constant text[] := ARRAY['NOTA_DE_CREDITO', 'NOTA_DE_DEBITO', 'DEVOLUCION', 'FACTURA_COMPLEMENTARIA'];
  v_tope bigint;
  v_cubierto bigint;
  v_vivos integer;
  v_alcanza boolean;
BEGIN
  IF (to_jsonb(NEW) - v_libres) IS DISTINCT FROM (to_jsonb(OLD) - v_libres) THEN
    RAISE EXCEPTION 'de una diferencia solo cambian su estado y su resolución' USING ERRCODE = '23514', CONSTRAINT = 'diferencia_inmutable';
  END IF;
  v_tope := round(abs(coalesce(OLD.importe_de_diferencia, 0)) * 100)::bigint;
  SELECT coalesce(sum(v.importe_cubierto), 0), count(*) INTO v_cubierto, v_vivos
    FROM public.vinculo_de_diferencia v WHERE v.empresa_id = OLD.empresa_id AND v.diferencia_id = OLD.id AND v.deshecho_en IS NULL;
  -- Una diferencia sin importe (o de cero) no tiene con qué cubrirse: no pide documento (se acepta o la corrige el proveedor). Con importe, queda resuelta cuando lo cubierto lo alcanza.
  v_alcanza := v_tope > 0 AND v_cubierto >= v_tope;

  IF NEW.estado = OLD.estado THEN
    IF NEW.estado = 'ESPERANDO_DOCUMENTO' AND (NEW.resolucion IS DISTINCT FROM OLD.resolucion OR NEW.motivo IS DISTINCT FROM OLD.motivo OR NEW.pedida_por IS DISTINCT FROM OLD.pedida_por) THEN
      -- Cambiar lo que se pidió: solo mientras espera y sin ningún documento vinculado (ni parcial).
      IF v_vivos > 0 THEN
        RAISE EXCEPTION 'la diferencia ya tiene un documento vinculado: no se cambia lo que se pidió' USING ERRCODE = '23514', CONSTRAINT = 'diferencia_con_vinculo';
      END IF;
      IF NEW.resuelta_por IS DISTINCT FROM OLD.resuelta_por OR NEW.resuelta_en IS DISTINCT FROM OLD.resuelta_en THEN
        RAISE EXCEPTION 'la resolución solo se fija al resolver la diferencia' USING ERRCODE = '23514', CONSTRAINT = 'diferencia_inmutable';
      END IF;
      NEW.pedida_en := now();
      RETURN NEW;
    END IF;
    IF NEW.resolucion IS DISTINCT FROM OLD.resolucion OR NEW.motivo IS DISTINCT FROM OLD.motivo OR NEW.resuelta_por IS DISTINCT FROM OLD.resuelta_por
       OR NEW.resuelta_en IS DISTINCT FROM OLD.resuelta_en OR NEW.pedida_por IS DISTINCT FROM OLD.pedida_por OR NEW.pedida_en IS DISTINCT FROM OLD.pedida_en THEN
      RAISE EXCEPTION 'la resolución solo se fija al resolver la diferencia' USING ERRCODE = '23514', CONSTRAINT = 'diferencia_inmutable';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.estado = 'ABIERTA' AND NEW.estado = 'ESPERANDO_DOCUMENTO' THEN
    IF NEW.resolucion IS NULL OR NOT (NEW.resolucion = ANY (v_con_documento)) THEN
      RAISE EXCEPTION 'esperando documento exige una de las resoluciones con documento' USING ERRCODE = '23514', CONSTRAINT = 'diferencia_transicion_invalida';
    END IF;
    IF v_tope = 0 THEN
      RAISE EXCEPTION 'una diferencia sin importe no puede esperar un documento' USING ERRCODE = '23514', CONSTRAINT = 'diferencia_sin_importe';
    END IF;
    NEW.pedida_en := now();
  ELSIF OLD.estado = 'ABIERTA' AND NEW.estado = 'RESUELTA' THEN
    IF NEW.resolucion IS NULL OR NOT (NEW.resolucion IN ('ACEPTADA', 'CORREGIDA_POR_EL_PROVEEDOR', 'DENTRO_DE_TOLERANCIA')) THEN
      RAISE EXCEPTION 'una resolución con documento pasa por «esperando documento»' USING ERRCODE = '23514', CONSTRAINT = 'diferencia_transicion_invalida';
    END IF;
    NEW.resuelta_en := now();
  ELSIF OLD.estado = 'ESPERANDO_DOCUMENTO' AND NEW.estado = 'RESUELTA' THEN
    IF NEW.resolucion IS DISTINCT FROM OLD.resolucion OR NEW.motivo IS DISTINCT FROM OLD.motivo OR NEW.pedida_por IS DISTINCT FROM OLD.pedida_por OR NEW.pedida_en IS DISTINCT FROM OLD.pedida_en THEN
      RAISE EXCEPTION 'al resolverse por documento no cambia lo que se pidió' USING ERRCODE = '23514', CONSTRAINT = 'diferencia_inmutable';
    END IF;
    IF NOT v_alcanza THEN
      RAISE EXCEPTION 'lo cubierto por los documentos no alcanza para resolver la diferencia' USING ERRCODE = '23514', CONSTRAINT = 'diferencia_cobertura_incompleta';
    END IF;
    NEW.resuelta_en := now();
  ELSIF OLD.estado = 'RESUELTA' AND NEW.estado = 'ESPERANDO_DOCUMENTO' THEN
    IF NOT (OLD.resolucion = ANY (v_con_documento)) OR v_alcanza THEN
      RAISE EXCEPTION 'una diferencia resuelta no se reabre' USING ERRCODE = '23514', CONSTRAINT = 'diferencia_transicion_invalida';
    END IF;
    IF NEW.resolucion IS DISTINCT FROM OLD.resolucion OR NEW.motivo IS DISTINCT FROM OLD.motivo OR NEW.pedida_por IS DISTINCT FROM OLD.pedida_por OR NEW.pedida_en IS DISTINCT FROM OLD.pedida_en THEN
      RAISE EXCEPTION 'al volver a esperar no cambia lo que se pidió' USING ERRCODE = '23514', CONSTRAINT = 'diferencia_inmutable';
    END IF;
    NEW.resuelta_por := NULL;
    NEW.resuelta_en := NULL;
  ELSIF NEW.estado = 'ANULADA' AND OLD.estado IN ('ABIERTA', 'ESPERANDO_DOCUMENTO', 'RESUELTA') THEN
    -- Al anularse con la conciliación, lo que ya estaba resuelto o pedido conserva su resolución y su autor (queda el rastro).
    NEW.resolucion := OLD.resolucion;
    NEW.motivo := OLD.motivo;
    NEW.resuelta_por := OLD.resuelta_por;
    NEW.resuelta_en := OLD.resuelta_en;
    NEW.pedida_por := OLD.pedida_por;
    NEW.pedida_en := OLD.pedida_en;
  ELSE
    RAISE EXCEPTION 'transición de estado no permitida: % -> %', OLD.estado, NEW.estado USING ERRCODE = '23514', CONSTRAINT = 'diferencia_transicion_invalida';
  END IF;
  RETURN NEW;
END
$$;

-- ------------------------------------------------------------------------------------------------
-- Vincular: toda la validación y la cobertura viven acá (servidor y SQL directo pasan por lo mismo).
-- Orden de cerraduras: documento (FOR SHARE) → diferencia (FOR UPDATE) → cobertura (UPDATE).
-- ------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION compras_vinculo_de_diferencia_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  d record;
  v_doc_proveedor uuid;
  v_doc_clase text;
  v_doc_naturaleza text;
  v_a_favor boolean;
  v_doc_neto numeric;
  v_doc_no_gravado numeric;
  v_doc_exento numeric;
  v_doc_iva numeric;
  v_origen_proveedor uuid;
  v_articulo uuid;
  v_capacidad bigint;
  v_cantidad_de_linea numeric;
  v_tope bigint;
  v_otros bigint;
  v_actualizadas integer;
BEGIN
  -- 1) El documento (primero), vigente y sin que lo anulen mientras se vincula.
  IF NEW.comprobante_id IS NOT NULL THEN
    SELECT c.proveedor_id, c.clase, c.naturaleza, c.neto_gravado, c.no_gravado, c.exento, c.iva INTO v_doc_proveedor, v_doc_clase, v_doc_naturaleza, v_doc_neto, v_doc_no_gravado, v_doc_exento, v_doc_iva
      FROM public.comprobante_de_proveedor c WHERE c.id = NEW.comprobante_id AND c.empresa_id = NEW.empresa_id AND c.estado = 'REGISTRADO' FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'el documento no existe o no está vigente' USING ERRCODE = '23514', CONSTRAINT = 'vinculo_documento_no_vigente';
    END IF;
    IF v_doc_naturaleza <> 'MERCADERIA' THEN
      RAISE EXCEPTION 'un gasto no cubre una diferencia de mercadería' USING ERRCODE = '23514', CONSTRAINT = 'vinculo_documento_clase';
    END IF;
  ELSE
    SELECT dv.proveedor_id INTO v_doc_proveedor FROM public.devolucion_a_proveedor dv
     WHERE dv.id = NEW.devolucion_id AND dv.empresa_id = NEW.empresa_id AND dv.estado = 'CONFIRMADA' FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'la devolución no existe o no está confirmada' USING ERRCODE = '23514', CONSTRAINT = 'vinculo_documento_no_vigente';
    END IF;
  END IF;

  -- 2) La diferencia (después), que tiene que estar esperando un documento.
  SELECT * INTO d FROM public.diferencia_de_compra x WHERE x.id = NEW.diferencia_id AND x.empresa_id = NEW.empresa_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'la diferencia no existe' USING ERRCODE = '23503', CONSTRAINT = 'vinculo_diferencia_fkey';
  END IF;
  IF d.estado <> 'ESPERANDO_DOCUMENTO' THEN
    RAISE EXCEPTION 'la diferencia no espera un documento' USING ERRCODE = '23514', CONSTRAINT = 'vinculo_diferencia_no_espera';
  END IF;

  -- 3) Mismo proveedor, clase que corresponde a lo pedido y, si es devolución, el mismo artículo.
  SELECT c.proveedor_id INTO v_origen_proveedor FROM public.comprobante_de_proveedor c WHERE c.id = d.comprobante_id AND c.empresa_id = d.empresa_id;
  IF v_doc_proveedor IS DISTINCT FROM v_origen_proveedor THEN
    RAISE EXCEPTION 'el documento es de otro proveedor' USING ERRCODE = '23514', CONSTRAINT = 'vinculo_proveedor_distinto';
  END IF;
  IF NOT (
    (d.resolucion = 'NOTA_DE_CREDITO' AND NEW.comprobante_id IS NOT NULL AND v_doc_clase = 'NOTA_DE_CREDITO')
    OR (d.resolucion = 'NOTA_DE_DEBITO' AND NEW.comprobante_id IS NOT NULL AND v_doc_clase = 'NOTA_DE_DEBITO')
    OR (d.resolucion = 'FACTURA_COMPLEMENTARIA' AND NEW.comprobante_id IS NOT NULL AND v_doc_clase = 'FACTURA' AND NEW.comprobante_id <> d.comprobante_id)
    OR (d.resolucion = 'DEVOLUCION' AND NEW.devolucion_id IS NOT NULL)) THEN
    RAISE EXCEPTION 'el documento no es de la clase que se pidió' USING ERRCODE = '23514', CONSTRAINT = 'vinculo_documento_clase';
  END IF;
  -- Sentido: lo da la CLASE del documento, no el signo de ningún importe cubierto (siempre positivo): nota de crédito y devolución son A FAVOR nuestro (cubren lo facturado de más, importe de la diferencia > 0); nota de débito y
  -- factura complementaria, EN CONTRA (lo facturado de menos, importe < 0). Una diferencia sin importe no tiene sentido ni con qué cubrirse: no se vincula nada.
  v_a_favor := NEW.devolucion_id IS NOT NULL OR v_doc_clase = 'NOTA_DE_CREDITO';
  IF coalesce(d.importe_de_diferencia, 0) = 0 THEN
    RAISE EXCEPTION 'una diferencia sin importe no se cubre con documentos' USING ERRCODE = '23514', CONSTRAINT = 'vinculo_diferencia_sin_importe';
  END IF;
  IF d.importe_de_diferencia > 0 AND NOT v_a_favor THEN
    RAISE EXCEPTION 'la diferencia es de más: el documento va en sentido contrario' USING ERRCODE = '23514', CONSTRAINT = 'vinculo_sentido';
  END IF;
  IF d.importe_de_diferencia < 0 AND v_a_favor THEN
    RAISE EXCEPTION 'la diferencia es de menos: el documento va en sentido contrario' USING ERRCODE = '23514', CONSTRAINT = 'vinculo_sentido';
  END IF;

  IF NEW.devolucion_id IS NOT NULL THEN
    SELECT l.articulo_id, l.cantidad INTO v_articulo, v_cantidad_de_linea FROM public.linea_de_devolucion l
     WHERE l.empresa_id = NEW.empresa_id AND l.devolucion_id = NEW.devolucion_id AND l.numero = NEW.linea_de_devolucion;
    IF NOT EXISTS (
      SELECT 1 FROM public.asignacion_de_conciliacion a
        JOIN public.linea_de_recepcion lr ON lr.empresa_id = a.empresa_id AND lr.recepcion_id = a.recepcion_id AND lr.numero = a.linea_de_recepcion
        JOIN public.articulo_de_stock ar ON ar.empresa_id = lr.empresa_id AND ar.producto_id = lr.producto_id
       WHERE a.empresa_id = d.empresa_id AND a.conciliacion_id = d.conciliacion_id AND a.acto = 'CONCILIACION' AND a.comprobante_id = d.comprobante_id
         AND a.linea_de_comprobante = d.linea_de_comprobante AND ar.id = v_articulo) THEN
      RAISE EXCEPTION 'la línea de la devolución no es del artículo de la diferencia' USING ERRCODE = '23514', CONSTRAINT = 'vinculo_articulo_distinto';
    END IF;
    -- Por cantidad valorizada al precio unitario de la diferencia (|importe| / cantidad de la diferencia, un redondeo medio-arriba al centavo): con 1 unidad no se cubre toda la plata.
    IF coalesce(d.cantidad_de_diferencia, 0) <= 0
       OR NEW.importe_cubierto > round(abs(coalesce(d.importe_de_diferencia, 0)) * 100 * NEW.cantidad_cubierta / d.cantidad_de_diferencia) THEN
      RAISE EXCEPTION 'lo cubierto por la devolución supera el valor de la cantidad devuelta' USING ERRCODE = '23514', CONSTRAINT = 'vinculo_supera_el_valor_de_la_cantidad';
    END IF;
  END IF;

  -- 4) El tope de la diferencia: lo cubierto vivo más lo nuevo no pasa su importe (la base lo impide aunque dos vínculos lleguen a la vez: la diferencia está tomada).
  v_tope := round(abs(coalesce(d.importe_de_diferencia, 0)) * 100)::bigint;
  SELECT coalesce(sum(v.importe_cubierto), 0) INTO v_otros FROM public.vinculo_de_diferencia v WHERE v.empresa_id = NEW.empresa_id AND v.diferencia_id = NEW.diferencia_id AND v.deshecho_en IS NULL;
  IF NEW.importe_cubierto <= 0 OR v_otros + NEW.importe_cubierto > v_tope THEN
    RAISE EXCEPTION 'el vínculo cubre más de lo que falta de la diferencia' USING ERRCODE = '23514', CONSTRAINT = 'vinculo_supera_la_diferencia';
  END IF;

  -- 5) La cobertura del documento (última): se crea con su capacidad y se le suma lo cubierto; el CHECK de la cobertura impide pasar el tope.
  IF NEW.comprobante_id IS NOT NULL THEN
    v_capacidad := round((v_doc_neto + v_doc_no_gravado + v_doc_exento + CASE WHEN d.base_de_comparacion = 'TOTAL' THEN v_doc_iva ELSE 0 END) * 100)::bigint;
    INSERT INTO public.cobertura_de_documento (empresa_id, comprobante_id, base_de_comparacion, capacidad_en_centavos, cubierto_en_centavos)
    VALUES (NEW.empresa_id, NEW.comprobante_id, d.base_de_comparacion, v_capacidad, 0) ON CONFLICT DO NOTHING;
    UPDATE public.cobertura_de_documento c SET cubierto_en_centavos = c.cubierto_en_centavos + NEW.importe_cubierto
     WHERE c.empresa_id = NEW.empresa_id AND c.comprobante_id = NEW.comprobante_id AND c.base_de_comparacion = d.base_de_comparacion;
  ELSE
    INSERT INTO public.cobertura_de_documento (empresa_id, devolucion_id, linea_de_devolucion, capacidad_de_cantidad, cubierta_de_cantidad)
    VALUES (NEW.empresa_id, NEW.devolucion_id, NEW.linea_de_devolucion, v_cantidad_de_linea, 0) ON CONFLICT DO NOTHING;
    UPDATE public.cobertura_de_documento c SET cubierta_de_cantidad = c.cubierta_de_cantidad + NEW.cantidad_cubierta
     WHERE c.empresa_id = NEW.empresa_id AND c.devolucion_id = NEW.devolucion_id AND c.linea_de_devolucion = NEW.linea_de_devolucion;
  END IF;
  GET DIAGNOSTICS v_actualizadas = ROW_COUNT;
  IF v_actualizadas <> 1 THEN
    -- La cobertura del documento quedó fijada con la otra base: no se mezclan en un mismo documento.
    RAISE EXCEPTION 'el documento ya cubre diferencias medidas con otra base' USING ERRCODE = '23514', CONSTRAINT = 'vinculo_documento_sin_saldo';
  END IF;
  RETURN NEW;
END
$$;

-- Después de vincular: si lo cubierto alcanza, la diferencia queda RESUELTA (una sola regla, acá; el caso de uso la lee).
CREATE OR REPLACE FUNCTION compras_vinculo_de_diferencia_resuelve() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_tope bigint;
  v_cubierto bigint;
  v_vivos integer;
BEGIN
  SELECT round(abs(coalesce(d.importe_de_diferencia, 0)) * 100)::bigint INTO v_tope FROM public.diferencia_de_compra d WHERE d.id = NEW.diferencia_id AND d.empresa_id = NEW.empresa_id;
  SELECT coalesce(sum(v.importe_cubierto), 0), count(*) INTO v_cubierto, v_vivos
    FROM public.vinculo_de_diferencia v WHERE v.empresa_id = NEW.empresa_id AND v.diferencia_id = NEW.diferencia_id AND v.deshecho_en IS NULL;
  IF v_tope > 0 AND v_cubierto >= v_tope THEN
    UPDATE public.diferencia_de_compra d SET estado = 'RESUELTA', resuelta_por = NEW.vinculado_por
     WHERE d.id = NEW.diferencia_id AND d.empresa_id = NEW.empresa_id AND d.estado = 'ESPERANDO_DOCUMENTO';
  END IF;
  RETURN NULL;
END
$$;

-- Un vínculo solo se deshace (con quién, cuándo y por qué); nada más cambia y no se rehace.
CREATE OR REPLACE FUNCTION compras_vinculo_de_diferencia_cambia() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_libres text[] := ARRAY['deshecho_en', 'deshecho_por', 'motivo_de_deshecho', 'version', 'actualizado_en'];
BEGIN
  IF (to_jsonb(NEW) - v_libres) IS DISTINCT FROM (to_jsonb(OLD) - v_libres) THEN
    RAISE EXCEPTION 'de un vínculo solo cambia que se deshizo' USING ERRCODE = '23514', CONSTRAINT = 'vinculo_inmutable';
  END IF;
  IF OLD.deshecho_en IS NOT NULL THEN
    RAISE EXCEPTION 'un vínculo deshecho no se rehace' USING ERRCODE = '23514', CONSTRAINT = 'vinculo_inmutable';
  END IF;
  IF NEW.deshecho_en IS NULL OR NEW.deshecho_por IS NULL OR NEW.motivo_de_deshecho IS NULL THEN
    RAISE EXCEPTION 'deshacer un vínculo lleva quién, cuándo y por qué' USING ERRCODE = '23514', CONSTRAINT = 'vinculo_deshecho_ck';
  END IF;
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS vinculo_1_alta ON vinculo_de_diferencia;
DROP TRIGGER IF EXISTS vinculo_2_resuelve ON vinculo_de_diferencia;
DROP TRIGGER IF EXISTS vinculo_3_cambia ON vinculo_de_diferencia;
DROP TRIGGER IF EXISTS vinculo_4_version ON vinculo_de_diferencia;
DROP TRIGGER IF EXISTS vinculo_sin_borrado ON vinculo_de_diferencia;
DROP TRIGGER IF EXISTS vinculo_sin_truncate ON vinculo_de_diferencia;
CREATE TRIGGER vinculo_1_alta BEFORE INSERT ON vinculo_de_diferencia FOR EACH ROW EXECUTE FUNCTION compras_vinculo_de_diferencia_alta();
CREATE TRIGGER vinculo_2_resuelve AFTER INSERT ON vinculo_de_diferencia FOR EACH ROW EXECUTE FUNCTION compras_vinculo_de_diferencia_resuelve();
CREATE TRIGGER vinculo_3_cambia BEFORE UPDATE ON vinculo_de_diferencia FOR EACH ROW EXECUTE FUNCTION compras_vinculo_de_diferencia_cambia();
CREATE TRIGGER vinculo_4_version BEFORE UPDATE ON vinculo_de_diferencia FOR EACH ROW EXECUTE FUNCTION fijar_version_y_fecha();
CREATE TRIGGER vinculo_sin_borrado BEFORE DELETE ON vinculo_de_diferencia FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER vinculo_sin_truncate BEFORE TRUNCATE ON vinculo_de_diferencia FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

-- ------------------------------------------------------------------------------------------------
-- Anular el documento: sus vínculos se deshacen (con rastro) y las diferencias que resolvía vuelven a esperar documento, en la misma transacción.
-- El documento ya está tomado por su propio UPDATE; después las diferencias (por id) y al final la cobertura.
-- ------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION compras_documento_anulado_deshace_vinculos() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_persona uuid;
  v_es_comprobante boolean := TG_TABLE_NAME = 'comprobante_de_proveedor';
  v_diferencias uuid[];
BEGIN
  -- La columna se llama distinto en cada tabla (anulado_por / anulada_por): se lee por nombre para que la misma función sirva a las dos.
  v_persona := (to_jsonb(NEW) ->> CASE WHEN v_es_comprobante THEN 'anulado_por' ELSE 'anulada_por' END)::uuid;
  -- Los CHECK de la anulación ya exigen quién anuló; esta guarda deja el error explícito si alguna vez no viniera.
  IF v_persona IS NULL THEN
    RAISE EXCEPTION 'anular un documento con vínculos lleva quién lo anuló' USING ERRCODE = '23514', CONSTRAINT = 'vinculo_deshecho_ck';
  END IF;
  -- Las diferencias afectadas, tomadas en orden de id.
  PERFORM 1 FROM public.diferencia_de_compra d
   WHERE d.empresa_id = NEW.empresa_id
     AND d.id IN (SELECT v.diferencia_id FROM public.vinculo_de_diferencia v WHERE v.empresa_id = NEW.empresa_id AND v.deshecho_en IS NULL
                   AND CASE WHEN v_es_comprobante THEN v.comprobante_id = NEW.id ELSE v.devolucion_id = NEW.id END)
   ORDER BY d.id FOR UPDATE;
  -- La cobertura del documento (en orden de id), antes de tocar nada más.
  PERFORM 1 FROM public.cobertura_de_documento c
   WHERE c.empresa_id = NEW.empresa_id AND CASE WHEN v_es_comprobante THEN c.comprobante_id = NEW.id ELSE c.devolucion_id = NEW.id END
   ORDER BY c.id FOR UPDATE;
  WITH deshechos AS (
    UPDATE public.vinculo_de_diferencia v
       SET deshecho_en = now(), deshecho_por = v_persona, motivo_de_deshecho = 'DOCUMENTO_ANULADO'
     WHERE v.empresa_id = NEW.empresa_id AND v.deshecho_en IS NULL
       AND CASE WHEN v_es_comprobante THEN v.comprobante_id = NEW.id ELSE v.devolucion_id = NEW.id END
    RETURNING v.diferencia_id)
  SELECT array_agg(DISTINCT diferencia_id) INTO v_diferencias FROM deshechos;
  UPDATE public.cobertura_de_documento c
     SET cubierto_en_centavos = CASE WHEN c.comprobante_id IS NOT NULL THEN 0 ELSE c.cubierto_en_centavos END,
         cubierta_de_cantidad = CASE WHEN c.devolucion_id IS NOT NULL THEN 0 ELSE c.cubierta_de_cantidad END
   WHERE c.empresa_id = NEW.empresa_id AND CASE WHEN v_es_comprobante THEN c.comprobante_id = NEW.id ELSE c.devolucion_id = NEW.id END;
  -- Las que estaban resueltas por este documento y ya no alcanzan vuelven a esperar (la base lo verifica en su disparador).
  UPDATE public.diferencia_de_compra d SET estado = 'ESPERANDO_DOCUMENTO'
   WHERE d.empresa_id = NEW.empresa_id AND d.estado = 'RESUELTA' AND d.resolucion IN ('NOTA_DE_CREDITO', 'NOTA_DE_DEBITO', 'DEVOLUCION', 'FACTURA_COMPLEMENTARIA')
     AND d.id = ANY (coalesce(v_diferencias, ARRAY[]::uuid[]));
  RETURN NULL;
END
$$;

DROP TRIGGER IF EXISTS comprobante_anulado_deshace_vinculos ON comprobante_de_proveedor;
DROP TRIGGER IF EXISTS devolucion_anulada_deshace_vinculos ON devolucion_a_proveedor;
CREATE TRIGGER comprobante_anulado_deshace_vinculos AFTER UPDATE OF estado ON comprobante_de_proveedor
  FOR EACH ROW WHEN (OLD.estado IS DISTINCT FROM NEW.estado AND NEW.estado = 'ANULADO') EXECUTE FUNCTION compras_documento_anulado_deshace_vinculos();
CREATE TRIGGER devolucion_anulada_deshace_vinculos AFTER UPDATE OF estado ON devolucion_a_proveedor
  FOR EACH ROW WHEN (OLD.estado IS DISTINCT FROM NEW.estado AND NEW.estado = 'ANULADA') EXECUTE FUNCTION compras_documento_anulado_deshace_vinculos();

-- ------------------------------------------------------------------------------------------------
-- Anular la diferencia (con su conciliación): sus vínculos vivos se deshacen con rastro y devuelven la capacidad a cada documento. La diferencia ya está tomada por su UPDATE.
-- ------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION compras_diferencia_anulada_deshace_vinculos() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_persona uuid := public.app_persona_id();
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.vinculo_de_diferencia v WHERE v.empresa_id = NEW.empresa_id AND v.diferencia_id = NEW.id AND v.deshecho_en IS NULL) THEN
    RETURN NULL;
  END IF;
  IF v_persona IS NULL THEN
    RAISE EXCEPTION 'deshacer los vínculos de una diferencia anulada lleva quién' USING ERRCODE = '23514', CONSTRAINT = 'vinculo_deshecho_ck';
  END IF;
  -- Cobertura de los documentos de esta diferencia, en orden de id.
  PERFORM 1 FROM public.cobertura_de_documento c
   WHERE c.empresa_id = NEW.empresa_id
     AND EXISTS (SELECT 1 FROM public.vinculo_de_diferencia v WHERE v.empresa_id = c.empresa_id AND v.diferencia_id = NEW.id AND v.deshecho_en IS NULL
                  AND v.comprobante_id IS NOT DISTINCT FROM c.comprobante_id AND v.devolucion_id IS NOT DISTINCT FROM c.devolucion_id AND v.linea_de_devolucion IS NOT DISTINCT FROM c.linea_de_devolucion)
   ORDER BY c.id FOR UPDATE;
  WITH deshechos AS (
    UPDATE public.vinculo_de_diferencia v SET deshecho_en = now(), deshecho_por = v_persona, motivo_de_deshecho = 'DIFERENCIA_ANULADA'
     WHERE v.empresa_id = NEW.empresa_id AND v.diferencia_id = NEW.id AND v.deshecho_en IS NULL
    RETURNING v.comprobante_id, v.devolucion_id, v.linea_de_devolucion, v.importe_cubierto, v.cantidad_cubierta),
  sumas AS (
    SELECT comprobante_id, devolucion_id, linea_de_devolucion, sum(importe_cubierto) AS importe, sum(cantidad_cubierta) AS cantidad
      FROM deshechos GROUP BY comprobante_id, devolucion_id, linea_de_devolucion)
  UPDATE public.cobertura_de_documento c
     SET cubierto_en_centavos = c.cubierto_en_centavos - s.importe,
         cubierta_de_cantidad = CASE WHEN c.devolucion_id IS NOT NULL THEN c.cubierta_de_cantidad - s.cantidad ELSE c.cubierta_de_cantidad END
    FROM sumas s
   WHERE c.empresa_id = NEW.empresa_id AND c.comprobante_id IS NOT DISTINCT FROM s.comprobante_id AND c.devolucion_id IS NOT DISTINCT FROM s.devolucion_id
     AND c.linea_de_devolucion IS NOT DISTINCT FROM s.linea_de_devolucion;
  RETURN NULL;
END
$$;
DROP TRIGGER IF EXISTS diferencia_3_anulada_deshace_vinculos ON diferencia_de_compra;
CREATE TRIGGER diferencia_3_anulada_deshace_vinculos AFTER UPDATE OF estado ON diferencia_de_compra
  FOR EACH ROW WHEN (OLD.estado IS DISTINCT FROM NEW.estado AND NEW.estado = 'ANULADA') EXECUTE FUNCTION compras_diferencia_anulada_deshace_vinculos();

-- ================================================================================================
-- 3. Privilegios y RLS
-- ================================================================================================
REVOKE ALL ON vinculo_de_diferencia, cobertura_de_documento FROM PUBLIC;
GRANT SELECT ON vinculo_de_diferencia, cobertura_de_documento TO pedernal_app;
GRANT INSERT (id, empresa_id, diferencia_id, comprobante_id, devolucion_id, linea_de_devolucion, importe_cubierto, cantidad_cubierta, vinculado_por, clave_idempotencia, huella) ON vinculo_de_diferencia TO pedernal_app;
GRANT UPDATE (deshecho_en, deshecho_por, motivo_de_deshecho) ON vinculo_de_diferencia TO pedernal_app;
GRANT INSERT (empresa_id, comprobante_id, devolucion_id, linea_de_devolucion, base_de_comparacion, capacidad_en_centavos, cubierto_en_centavos, capacidad_de_cantidad, cubierta_de_cantidad) ON cobertura_de_documento TO pedernal_app;
GRANT UPDATE (cubierto_en_centavos, cubierta_de_cantidad) ON cobertura_de_documento TO pedernal_app;
GRANT UPDATE (pedida_por) ON diferencia_de_compra TO pedernal_app;

DO $$
DECLARE
  v_tabla text;
BEGIN
  FOREACH v_tabla IN ARRAY ARRAY['vinculo_de_diferencia', 'cobertura_de_documento'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', v_tabla);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', v_tabla);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', v_tabla || '_app_leer', v_tabla);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', v_tabla || '_app_alta', v_tabla);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', v_tabla || '_app_cambiar', v_tabla);
    EXECUTE format('CREATE POLICY %I ON %I FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()))', v_tabla || '_app_leer', v_tabla);
    EXECUTE format('CREATE POLICY %I ON %I FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))', v_tabla || '_app_alta', v_tabla);
    EXECUTE format('CREATE POLICY %I ON %I FOR UPDATE TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
      WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))', v_tabla || '_app_cambiar', v_tabla);
  END LOOP;
END
$$;

-- ================================================================================================
-- 4. Si se reaplica después de la reversión: lo que esperaba documento vuelve a esperarlo (solo lo que sigue ABIERTA; lo resuelto mientras tanto no se toca).
-- ================================================================================================
DO $$
BEGIN
  IF to_regclass('public.diferencia_esperando_respaldada') IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
      RAISE EXCEPTION 'reaplicar sobre un respaldo necesita que el rol que migra evada RLS (superusuario o BYPASSRLS): sin eso no vería lo respaldado' USING ERRCODE = '55000';
    END IF;
    ALTER TABLE public.diferencia_de_compra DISABLE TRIGGER diferencia_1_cambia;
    UPDATE public.diferencia_de_compra d
       SET estado = 'ESPERANDO_DOCUMENTO', resolucion = r.resolucion, motivo = r.motivo, pedida_por = r.pedida_por, pedida_en = r.pedida_en
      FROM public.diferencia_esperando_respaldada r
     WHERE r.empresa_id = d.empresa_id AND r.diferencia_id = d.id AND r.restaurada_en IS NULL AND d.estado = 'ABIERTA';
    ALTER TABLE public.diferencia_de_compra ENABLE TRIGGER diferencia_1_cambia;
    UPDATE public.diferencia_esperando_respaldada r SET restaurada_en = now()
     WHERE r.restaurada_en IS NULL AND EXISTS (SELECT 1 FROM public.diferencia_de_compra d WHERE d.empresa_id = r.empresa_id AND d.id = r.diferencia_id AND d.estado = 'ESPERANDO_DOCUMENTO');
  END IF;
END
$$;
