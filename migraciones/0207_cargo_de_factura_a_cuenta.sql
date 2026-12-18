-- 0207_cargo_de_factura_a_cuenta: A (dueño, 18/12/2026: «Un cargo en cuenta corriente»): una factura emitida a mano a un cliente deja un CARGO en su cuenta corriente, y el cobro lo cancela como cualquier venta a cuenta.
-- Dos cosas, las dos ADITIVAS (no cambian filas ni restricciones existentes y no rellenan nada):
--  1. Siembra la clase `CARGO_DE_FACTURA_A_CUENTA` (A_COBRAR, signo +, sin detalle, ADMITE vencimiento) en `clase_de_asiento` (0092). Clase propia, y no la del cargo de un ticket, para que el estado de cuenta distinga una factura de una
--     venta de mostrador sin tocar ningún texto aprobado. Es `clase_de_asiento` global, de solo inserción y con RLS FORZADA: igual que 0182, se suelta la fuerza solo mientras se siembra y se restituye en la misma transacción.
--  2. Crea UNA tabla, `factura_cargada_a_cuenta`: la MARCA de que una factura ya se cargó a la cuenta de su cliente (o de que no tenía efecto y por qué), una fila por factura y empresa. Es la clave de idempotencia del barrido del
--     cron y del trabajo (uno inserta y el otro choca con la única) y el registro de lo que se asentó. Espejo de `nota_de_credito_aplicada_a_cuenta` (0199).
--
-- Reglas de esta migración (las mismas de 0199): solo inserción (nadie recibe UPDATE ni DELETE y los disparadores los frenan aun al dueño), INSERT por columna, RLS activa y FORZADA con una política por comando, toda única con
--   `empresa_id`, claves foráneas COMPUESTAS entre tablas de empresa, `id` con `uuidv7()` (CLAUDE.md, desde 0180), ninguna función SECURITY DEFINER, `search_path` fijo y tablas con `public.`.
-- Cerraduras de la base (las prueba `test/integracion/cuenta-corriente-factura-cargada.test.ts`): una fila CARGADA cita una FACTURA AUTORIZADA de origen MANUAL de su misma empresa, con un asiento A_COBRAR de la clase nueva, ORIGINAL, de la
--   parte receptora de esa factura, por el total de la factura, con origen `fiscal.comprobante` y el id de la factura; una fila SIN_EFECTO no asigna nada ni cita asiento y dice por qué. Una nota de crédito o de débito, o una factura que
--   nace de un ticket (su cargo ya sale del ticket), no se puede marcar como cargada.
-- Reversión: `migraciones/reversiones/0207_revertir_cargo_de_factura_a_cuenta.sql` — FRENA si hay filas o asientos de la clase (son registros de lo asentado: no se descartan sin decisión del dueño).
-- DEPENDE de 0009 (comprobante), 0092 (libro de saldos) y 0180 en adelante (`uuidv7()`). Solo corre contra el Postgres local de las pruebas; nunca contra Neon (la aplica `migrar.yml`).

DO $$
BEGIN
  IF to_regclass('public.comprobante') IS NULL OR to_regclass('public.asiento_de_saldo') IS NULL OR to_regclass('public.clase_de_asiento') IS NULL
     OR to_regprocedure('pg_catalog.uuidv7()') IS NULL OR to_regprocedure('public.solo_insercion()') IS NULL
     OR to_regprocedure('public.app_empresa_id()') IS NULL OR to_regprocedure('public.empresa_operable(uuid)') IS NULL THEN
    RAISE EXCEPTION '0207 necesita 0009, 0092 y las funciones de contexto aplicadas antes y Postgres 18 (uuidv7)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.factura_cargada_a_cuenta') IS NOT NULL THEN
    RAISE EXCEPTION 'la factura cargada a cuenta nace en 0207: la tabla ya existe (alguien la creó a mano); hay que revisarla antes de migrar'
      USING ERRCODE = '55000';
  END IF;
END
$$;

-- ---------------------------------------------------------------------------------------------
-- 1. La clase del cargo de una factura
-- ---------------------------------------------------------------------------------------------
ALTER TABLE clase_de_asiento NO FORCE ROW LEVEL SECURITY;
INSERT INTO clase_de_asiento (sentido, clase, signo, exige_detalle, admite_vencimiento) VALUES
  ('A_COBRAR', 'CARGO_DE_FACTURA_A_CUENTA', '+', false, true)
ON CONFLICT (sentido, clase) DO NOTHING;
ALTER TABLE clase_de_asiento FORCE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------------------------
-- 2. La marca de «esta factura ya se cargó a la cuenta»
-- ---------------------------------------------------------------------------------------------
CREATE TABLE factura_cargada_a_cuenta (
  id                uuid NOT NULL DEFAULT uuidv7(),
  empresa_id        uuid NOT NULL,
  comprobante_id    uuid NOT NULL,                 -- la factura
  resultado         text NOT NULL,                 -- CARGADA | SIN_EFECTO
  motivo_sin_efecto text,                          -- solo SIN_EFECTO: un código, no un texto que vea el cliente
  importe           numeric(18,2) NOT NULL,        -- lo que se cargó (el total de la factura); 0 en SIN_EFECTO
  moneda            char(3) NOT NULL DEFAULT 'ARS',
  asiento_id        uuid,                          -- el asiento CARGO_DE_FACTURA_A_CUENTA (solo CARGADA)
  cargada_por       uuid NOT NULL,                 -- la persona que emitió la factura (el libro exige un actor)
  cargada_en        timestamptz NOT NULL,          -- el `ahora` de la aplicación, no now()
  creado_en         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT factura_cargada_pkey PRIMARY KEY (empresa_id, id),
  CONSTRAINT factura_cargada_comprobante_uk UNIQUE (empresa_id, comprobante_id),
  CONSTRAINT factura_cargada_asiento_uk UNIQUE (empresa_id, asiento_id),
  CONSTRAINT factura_cargada_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT factura_cargada_comprobante_fkey FOREIGN KEY (comprobante_id, empresa_id) REFERENCES comprobante (id, empresa_id),
  CONSTRAINT factura_cargada_asiento_fkey FOREIGN KEY (empresa_id, asiento_id) REFERENCES asiento_de_saldo (empresa_id, id),
  CONSTRAINT factura_cargada_persona_fkey FOREIGN KEY (cargada_por) REFERENCES persona (id),
  CONSTRAINT factura_cargada_moneda_ck CHECK (moneda = 'ARS'),
  CONSTRAINT factura_cargada_resultado_ck CHECK (resultado IN ('CARGADA', 'SIN_EFECTO')),
  CONSTRAINT factura_cargada_importe_ck CHECK (importe >= 0 AND importe <= 999999999.99),
  CONSTRAINT factura_cargada_motivo_ck CHECK (motivo_sin_efecto IS NULL OR motivo_sin_efecto ~ '^[A-Z_]{1,60}$'),
  -- Forma por resultado: CARGADA carga algo y cita su asiento; SIN_EFECTO no carga nada ni cita asiento y dice por qué.
  CONSTRAINT factura_cargada_forma_ck CHECK (
    (resultado = 'CARGADA' AND importe > 0 AND asiento_id IS NOT NULL AND motivo_sin_efecto IS NULL)
    OR
    (resultado = 'SIN_EFECTO' AND importe = 0 AND asiento_id IS NULL AND motivo_sin_efecto IS NOT NULL)
  )
);

-- Lo que la base verifica al insertar una marca CARGADA (no confía en que el caso de uso lo haya mirado): la factura es una FACTURA AUTORIZADA de origen MANUAL de la misma empresa, y el asiento es
-- el cargo de ESA factura, a la parte receptora, por su total. Una SIN_EFECTO solo exige que sea una factura de la empresa. Corre con los derechos de quien inserta (la RLS de cada tabla sigue rigiendo).
CREATE FUNCTION factura_cargada_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_factura record;
  v_asiento record;
BEGIN
  SELECT c.clase, c.estado, c.origen_tipo, c.total, c.receptor_parte_id INTO v_factura
    FROM public.comprobante c WHERE c.id = NEW.comprobante_id AND c.empresa_id = NEW.empresa_id;
  IF NOT FOUND OR v_factura.clase <> 'FACTURA' THEN
    RAISE EXCEPTION 'solo una factura se carga a la cuenta del cliente'
      USING ERRCODE = '23514', CONSTRAINT = 'factura_cargada_solo_facturas';
  END IF;
  IF NEW.resultado = 'SIN_EFECTO' THEN
    RETURN NEW;
  END IF;
  IF v_factura.estado <> 'AUTORIZADO' OR v_factura.origen_tipo <> 'MANUAL' OR v_factura.receptor_parte_id IS NULL OR v_factura.total <> NEW.importe THEN
    RAISE EXCEPTION 'la factura cargada tiene que estar autorizada, ser emitida a mano, tener cliente y cargarse por su total'
      USING ERRCODE = '23514', CONSTRAINT = 'factura_cargada_factura_valida';
  END IF;
  SELECT a.sentido, a.clase, a.naturaleza, a.importe, a.parte_id, a.origen_tipo, a.origen_id, a.origen_orden INTO v_asiento
    FROM public.asiento_de_saldo a WHERE a.empresa_id = NEW.empresa_id AND a.id = NEW.asiento_id;
  IF NOT FOUND OR v_asiento.sentido <> 'A_COBRAR' OR v_asiento.clase <> 'CARGO_DE_FACTURA_A_CUENTA' OR v_asiento.naturaleza <> 'ORIGINAL'
     OR v_asiento.importe <> NEW.importe OR v_asiento.parte_id <> v_factura.receptor_parte_id
     OR v_asiento.origen_tipo <> 'fiscal.comprobante' OR v_asiento.origen_id <> NEW.comprobante_id OR v_asiento.origen_orden <> 1 THEN
    RAISE EXCEPTION 'el asiento de la marca tiene que ser el cargo de ESA factura, a su cliente y por su total'
      USING ERRCODE = '23514', CONSTRAINT = 'factura_cargada_asiento_valido';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER factura_cargada_validar BEFORE INSERT ON factura_cargada_a_cuenta FOR EACH ROW EXECUTE FUNCTION factura_cargada_validar();

-- Solo inserción, aun para el dueño de la base.
CREATE TRIGGER factura_cargada_solo_insercion BEFORE UPDATE OR DELETE ON factura_cargada_a_cuenta FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER factura_cargada_sin_truncate BEFORE TRUNCATE ON factura_cargada_a_cuenta FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

-- Privilegios: lectura e INSERT por columna; nadie recibe UPDATE ni DELETE. Solo la aplicación.
REVOKE ALL ON factura_cargada_a_cuenta FROM PUBLIC;
GRANT SELECT ON factura_cargada_a_cuenta TO pedernal_app;
GRANT INSERT (empresa_id, comprobante_id, resultado, motivo_sin_efecto, importe, moneda, asiento_id, cargada_por, cargada_en)
  ON factura_cargada_a_cuenta TO pedernal_app;

ALTER TABLE factura_cargada_a_cuenta ENABLE ROW LEVEL SECURITY;
ALTER TABLE factura_cargada_a_cuenta FORCE ROW LEVEL SECURITY;
CREATE POLICY factura_cargada_app_leer ON factura_cargada_a_cuenta FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY factura_cargada_app_alta ON factura_cargada_a_cuenta FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
