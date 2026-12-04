-- 0132_ajuste_de_imputacion_de_gastos: el AJUSTE DE IMPUTACIÓN de un gasto ya guardado (Compras, tramo GS-3; diseño «Gastos y compra de servicios» §5.4; decisión del dueño del 04/12/2026, DEC-COM-035).
-- Corrige el REPARTO por sucursal de un gasto SIN tocar el cargo, el IVA, el comprobante, el libro de saldos ni los pagos: entra un reparto nuevo (porcentajes que suman 100,00) con un motivo obligatorio. La imputación
-- original (`imputacion_de_comprobante`, 0129) no se toca nunca: cada ajuste es una fila nueva con su reparto, y la imputación VIGENTE de un gasto es la de su último ajuste o, si no hay, la original. Nada se borra ni se edita.
--
-- ADITIVA: crea dos tablas nuevas, sus funciones y disparadores, y los privilegios mínimos del rol de la aplicación (leer y agregar). No cambia ninguna tabla ni dato existentes: el código de antes la ignora.
-- Reglas (las de 0129 y 0037):
--  * SOLO INSERCIÓN (`solo_insercion`, sin TRUNCATE): un ajuste se corrige con otro ajuste. El rol de la aplicación solo recibe SELECT e INSERT por columna.
--  * Un ajuste solo es de un GASTO no anulado, numerado 1, 2, 3… sin saltos (`ajuste_de_imputacion_valido`); con el comprobante bloqueado por el caso de uso, dos ajustes a la vez chocan en la única `(comprobante, numero)`.
--  * Idempotencia: clave única por empresa (`ajuste_de_imputacion_clave_uk`) y huella del pedido; repetir no duplica.
--  * Los porcentajes de cada ajuste suman EXACTO 100,00, sin repetir sucursal (`NULLS NOT DISTINCT`: «sin sucursal» cuenta como una) y de la empresa (clave foránea compuesta). Todo se comprueba al confirmar la transacción, y
--    un ajuste sin ninguna fila de imputación no se confirma.
--  * Las filas de imputación solo entran en la MISMA transacción que su ajuste.
--  * RLS por empresa (leer, y agregar solo con la empresa operable).
--  * Reversión aparte y revisada: `migraciones/reversiones/0132_revertir_ajuste_de_imputacion_de_gastos.sql` (FRENA si ya hay ajustes: perderlos sería perder historia de quién corrigió qué).
-- DEPENDE de 0129 (el gasto y su imputación); se comprueba al empezar.

DO $$
BEGIN
  IF to_regclass('public.imputacion_de_comprobante') IS NULL THEN
    RAISE EXCEPTION '0132 necesita 0129 (rubros de gasto e imputación por sucursal) aplicada antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.ajuste_de_imputacion') IS NOT NULL OR to_regclass('public.imputacion_de_ajuste') IS NOT NULL THEN
    RAISE EXCEPTION 'el ajuste de imputación nace en 0132: ajuste_de_imputacion o imputacion_de_ajuste ya existen (alguien las creó a mano); hay que revisarlas antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE ajuste_de_imputacion (
  empresa_id         uuid NOT NULL REFERENCES empresa (id),
  comprobante_id     uuid NOT NULL,
  numero             integer NOT NULL CONSTRAINT ajuste_de_imputacion_numero_ck CHECK (numero >= 1),
  motivo             text NOT NULL CONSTRAINT ajuste_de_imputacion_motivo_ck CHECK (texto_de_catalogo_valido(motivo, 500)),
  clave_idempotencia text NOT NULL CONSTRAINT ajuste_de_imputacion_clave_ck CHECK (clave_idempotencia ~ '^[A-Za-z0-9_-]{16,128}$'),
  huella             text NOT NULL CONSTRAINT ajuste_de_imputacion_huella_ck CHECK (huella ~ '^[0-9a-f]{64}$'),
  registrado_en      timestamptz NOT NULL DEFAULT now(),
  registrado_por     uuid NOT NULL REFERENCES persona (id),
  CONSTRAINT ajuste_de_imputacion_pkey PRIMARY KEY (empresa_id, comprobante_id, numero),
  CONSTRAINT ajuste_de_imputacion_clave_uk UNIQUE (empresa_id, clave_idempotencia),
  CONSTRAINT ajuste_de_imputacion_comprobante_fkey FOREIGN KEY (comprobante_id, empresa_id) REFERENCES comprobante_de_proveedor (id, empresa_id)
);

CREATE TABLE imputacion_de_ajuste (
  empresa_id     uuid NOT NULL REFERENCES empresa (id),
  comprobante_id uuid NOT NULL,
  ajuste_numero  integer NOT NULL,
  numero         integer NOT NULL CONSTRAINT imputacion_de_ajuste_numero_ck CHECK (numero >= 1),
  sucursal_id    uuid,
  porcentaje     numeric(5,2) NOT NULL CONSTRAINT imputacion_de_ajuste_porcentaje_ck CHECK (porcentaje > 0 AND porcentaje <= 100),
  CONSTRAINT imputacion_de_ajuste_pkey PRIMARY KEY (empresa_id, comprobante_id, ajuste_numero, numero),
  CONSTRAINT imputacion_de_ajuste_sucursal_uk UNIQUE NULLS NOT DISTINCT (empresa_id, comprobante_id, ajuste_numero, sucursal_id),
  CONSTRAINT imputacion_de_ajuste_ajuste_fkey FOREIGN KEY (empresa_id, comprobante_id, ajuste_numero) REFERENCES ajuste_de_imputacion (empresa_id, comprobante_id, numero),
  CONSTRAINT imputacion_de_ajuste_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES sucursal (id, empresa_id)
);
CREATE INDEX imputacion_de_ajuste_sucursal_ix ON imputacion_de_ajuste (empresa_id, sucursal_id);

-- Un ajuste es de un GASTO que no está anulado y lleva el número siguiente (1, 2, 3…, sin saltos). El comprobante lo bloquea el caso de uso antes de insertar; si dos llegaran a la vez, la única de la clave primaria deja pasar a uno.
CREATE FUNCTION ajuste_de_imputacion_valido() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_naturaleza text;
  v_estado text;
  v_ultimo integer;
BEGIN
  SELECT c.naturaleza, c.estado INTO v_naturaleza, v_estado
    FROM public.comprobante_de_proveedor c WHERE c.id = NEW.comprobante_id AND c.empresa_id = NEW.empresa_id;
  IF NOT FOUND THEN
    RETURN NEW;                                     -- lo rechaza la clave foránea compuesta
  END IF;
  IF v_naturaleza <> 'GASTO' THEN
    RAISE EXCEPTION 'solo un gasto tiene ajustes de imputación' USING ERRCODE = '23514', CONSTRAINT = 'ajuste_de_imputacion_solo_de_gasto';
  END IF;
  IF v_estado = 'ANULADO' THEN
    RAISE EXCEPTION 'un gasto anulado no se ajusta' USING ERRCODE = '23514', CONSTRAINT = 'ajuste_de_imputacion_de_gasto_anulado';
  END IF;
  SELECT coalesce(max(a.numero), 0) INTO v_ultimo
    FROM public.ajuste_de_imputacion a WHERE a.empresa_id = NEW.empresa_id AND a.comprobante_id = NEW.comprobante_id;
  IF NEW.numero <> v_ultimo + 1 THEN
    RAISE EXCEPTION 'el ajuste de imputación lleva el número siguiente (%), no %', v_ultimo + 1, NEW.numero
      USING ERRCODE = '23514', CONSTRAINT = 'ajuste_de_imputacion_numero_salteado';
  END IF;
  RETURN NEW;
END
$$;

-- Una fila de imputación del ajuste solo entra en la MISMA transacción que su ajuste (como las líneas de un comprobante, C6).
CREATE FUNCTION imputacion_de_ajuste_en_la_transaccion_del_ajuste() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_ok boolean;
BEGIN
  SELECT a.registrado_en = now() INTO v_ok
    FROM public.ajuste_de_imputacion a WHERE a.empresa_id = NEW.empresa_id AND a.comprobante_id = NEW.comprobante_id AND a.numero = NEW.ajuste_numero;
  IF v_ok IS NOT TRUE THEN
    RAISE EXCEPTION 'la imputación solo entra en la transacción de su ajuste' USING ERRCODE = '23514', CONSTRAINT = 'imputacion_de_ajuste_cabecera_confirmada';
  END IF;
  RETURN NEW;
END
$$;

-- Los porcentajes de cada ajuste suman EXACTO 100,00 al confirmar la transacción; un ajuste sin ninguna fila suma cero y tampoco se confirma. Corre desde el ajuste y desde cada fila.
CREATE FUNCTION ajuste_de_imputacion_suma_cien() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_numero integer := CASE TG_TABLE_NAME WHEN 'ajuste_de_imputacion' THEN (to_jsonb(NEW) ->> 'numero')::integer ELSE (to_jsonb(NEW) ->> 'ajuste_numero')::integer END;
  v_suma numeric;
BEGIN
  SELECT coalesce(sum(i.porcentaje), 0) INTO v_suma
    FROM public.imputacion_de_ajuste i WHERE i.empresa_id = NEW.empresa_id AND i.comprobante_id = NEW.comprobante_id AND i.ajuste_numero = v_numero;
  IF v_suma <> 100.00 THEN
    RAISE EXCEPTION 'los porcentajes del ajuste suman % y tienen que sumar 100,00', v_suma
      USING ERRCODE = '23514', CONSTRAINT = 'ajuste_de_imputacion_no_suma_cien';
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER ajuste_de_imputacion_validar BEFORE INSERT ON ajuste_de_imputacion
  FOR EACH ROW EXECUTE FUNCTION ajuste_de_imputacion_valido();
CREATE CONSTRAINT TRIGGER ajuste_de_imputacion_cuadre AFTER INSERT ON ajuste_de_imputacion
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ajuste_de_imputacion_suma_cien();
CREATE TRIGGER imputacion_de_ajuste_cabecera BEFORE INSERT ON imputacion_de_ajuste
  FOR EACH ROW EXECUTE FUNCTION imputacion_de_ajuste_en_la_transaccion_del_ajuste();
CREATE CONSTRAINT TRIGGER imputacion_de_ajuste_cuadre AFTER INSERT ON imputacion_de_ajuste
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ajuste_de_imputacion_suma_cien();

CREATE TRIGGER ajuste_de_imputacion_solo_insercion BEFORE UPDATE OR DELETE ON ajuste_de_imputacion
  FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER ajuste_de_imputacion_sin_truncate BEFORE TRUNCATE ON ajuste_de_imputacion
  FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER imputacion_de_ajuste_solo_insercion BEFORE UPDATE OR DELETE ON imputacion_de_ajuste
  FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER imputacion_de_ajuste_sin_truncate BEFORE TRUNCATE ON imputacion_de_ajuste
  FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

-- Privilegios mínimos y RLS por empresa.
REVOKE ALL ON ajuste_de_imputacion, imputacion_de_ajuste FROM PUBLIC;
REVOKE ALL ON FUNCTION ajuste_de_imputacion_valido(), imputacion_de_ajuste_en_la_transaccion_del_ajuste(), ajuste_de_imputacion_suma_cien() FROM PUBLIC;

GRANT SELECT ON ajuste_de_imputacion, imputacion_de_ajuste TO pedernal_app;
GRANT INSERT (empresa_id, comprobante_id, numero, motivo, clave_idempotencia, huella, registrado_por) ON ajuste_de_imputacion TO pedernal_app;
GRANT INSERT (empresa_id, comprobante_id, ajuste_numero, numero, sucursal_id, porcentaje) ON imputacion_de_ajuste TO pedernal_app;

ALTER TABLE ajuste_de_imputacion ENABLE ROW LEVEL SECURITY;
ALTER TABLE ajuste_de_imputacion FORCE ROW LEVEL SECURITY;
ALTER TABLE imputacion_de_ajuste ENABLE ROW LEVEL SECURITY;
ALTER TABLE imputacion_de_ajuste FORCE ROW LEVEL SECURITY;

CREATE POLICY ajuste_de_imputacion_app_leer ON ajuste_de_imputacion FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY ajuste_de_imputacion_app_alta ON ajuste_de_imputacion FOR INSERT TO pedernal_app
  WITH CHECK (
    empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id)
    AND registrado_por IS NOT DISTINCT FROM (SELECT app_persona_id())
  );
CREATE POLICY imputacion_de_ajuste_app_leer ON imputacion_de_ajuste FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY imputacion_de_ajuste_app_alta ON imputacion_de_ajuste FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
