-- 0209_cargo_de_factura_a_cuenta: A (dueño, 18/12/2026: «Un cargo en cuenta corriente»): una factura emitida a mano a un cliente deja un CARGO en su cuenta corriente, y el cobro lo cancela como cualquier venta a cuenta.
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
--   La marca SIN_EFECTO es PERMANENTE (solo inserción + una por factura): por eso la base solo la deja sobre condiciones que NO CAMBIAN: que la factura no nazca a mano (`ORIGEN_NO_MANUAL`: el origen de un comprobante no se modifica) o que no tenga cliente
--   del directorio (`SIN_CLIENTE`: tampoco se modifica el receptor). Lo que todavía puede cambiar (una factura sin autorizar, un cliente sin cuenta habilitada o con la cuenta suspendida) NO se marca: el barrido lo saltea sin escribir y lo vuelve a mirar.
--   Por qué el disparador no bloquea las filas que lee (`FOR SHARE`): lo que mira de la factura (su clase, su origen, su receptor, su total y quién la creó) no se modifica nunca, y AUTORIZADO es un estado terminal (sin salidas, `estados-de-comprobante.ts`); el asiento
--   original tampoco se modifica (el libro solo inserta; anular agrega un espejo). No hay lectura que pueda quedar vieja entre el disparador y el insert.
--   Quién carga: `cargada_por` es la persona del CONTEXTO FIRMADO (`app_persona_id()`), nunca un dato libre, y tiene que ser quien EMITIÓ la factura (`comprobante.creado_por`) y quien registró el asiento: el trabajo del barrido corre con el contexto
--   operativo de esa persona (como el de las notas de crédito, 0199) y la auditoría de la empresa lo deja a su nombre. No hay una persona «sistema».
-- Reversión: `migraciones/reversiones/0209_revertir_cargo_de_factura_a_cuenta.sql` — FRENA si hay filas o asientos de la clase (son registros de lo asentado: no se descartan sin decisión del dueño). COSTO DE REVERTIR: con filas, la migración no se revierte sin esa decisión
--   (como 0199); sin filas, es inmediata y sin pérdida.
-- DEPENDE de 0009 (comprobante), 0092 (libro de saldos), 0176 (`app_persona_id()`) y 0180 en adelante (`uuidv7()`). Solo corre contra el Postgres local de las pruebas; nunca contra Neon (la aplica `migrar.yml`).

DO $$
BEGIN
  IF to_regclass('public.comprobante') IS NULL OR to_regclass('public.asiento_de_saldo') IS NULL OR to_regclass('public.clase_de_asiento') IS NULL
     OR to_regprocedure('pg_catalog.uuidv7()') IS NULL OR to_regprocedure('public.solo_insercion()') IS NULL
     OR to_regprocedure('public.app_empresa_id()') IS NULL OR to_regprocedure('public.empresa_operable(uuid)') IS NULL OR to_regprocedure('public.app_persona_id()') IS NULL THEN
    RAISE EXCEPTION '0209 necesita 0009, 0092 y las funciones de contexto aplicadas antes y Postgres 18 (uuidv7)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.factura_cargada_a_cuenta') IS NOT NULL THEN
    RAISE EXCEPTION 'la factura cargada a cuenta nace en 0209: la tabla ya existe (alguien la creó a mano); hay que revisarla antes de migrar'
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
  motivo_sin_efecto text,                          -- solo SIN_EFECTO: ORIGEN_NO_MANUAL | SIN_CLIENTE (un código, no un texto que vea el cliente)
  importe           numeric(18,2) NOT NULL,        -- lo que se cargó (el total de la factura); 0 en SIN_EFECTO
  moneda            char(3) NOT NULL DEFAULT 'ARS',
  asiento_id        uuid,                          -- el asiento CARGO_DE_FACTURA_A_CUENTA (solo CARGADA)
  cargada_por       uuid NOT NULL,                 -- la persona del contexto firmado = quien emitió la factura (el libro exige un actor)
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
  -- Los únicos motivos son condiciones que no cambian (ver el encabezado); un motivo nuevo exige otra migración.
  CONSTRAINT factura_cargada_motivo_ck CHECK (motivo_sin_efecto IS NULL OR motivo_sin_efecto IN ('ORIGEN_NO_MANUAL', 'SIN_CLIENTE')),
  -- Forma por resultado: CARGADA carga algo y cita su asiento; SIN_EFECTO no carga nada ni cita asiento y dice por qué.
  CONSTRAINT factura_cargada_forma_ck CHECK (
    (resultado = 'CARGADA' AND importe > 0 AND asiento_id IS NOT NULL AND motivo_sin_efecto IS NULL)
    OR
    (resultado = 'SIN_EFECTO' AND importe = 0 AND asiento_id IS NULL AND motivo_sin_efecto IS NOT NULL)
  )
);

-- Lo que la base verifica al insertar una marca (no confía en que el caso de uso lo haya mirado): quién la carga, que la factura sea una FACTURA de la empresa y, según el resultado, (CARGADA) que esté AUTORIZADA, sea de origen MANUAL y
-- tenga cliente, con su asiento por su total, o (SIN_EFECTO) que se dé la condición permanente que dice el motivo. Corre con los derechos de quien inserta (la RLS de cada tabla sigue rigiendo).
CREATE FUNCTION factura_cargada_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_factura record;
  v_asiento record;
BEGIN
  IF NEW.cargada_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la factura la carga a la cuenta la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'factura_cargada_persona_del_contexto';
  END IF;
  SELECT c.clase, c.estado, c.origen_tipo, c.total, c.moneda, c.receptor_parte_id, c.creado_por INTO v_factura
    FROM public.comprobante c WHERE c.id = NEW.comprobante_id AND c.empresa_id = NEW.empresa_id;
  IF NOT FOUND OR v_factura.clase IS DISTINCT FROM 'FACTURA' THEN
    RAISE EXCEPTION 'solo una factura se carga a la cuenta del cliente'
      USING ERRCODE = '23514', CONSTRAINT = 'factura_cargada_solo_facturas';
  END IF;
  IF NEW.cargada_por IS DISTINCT FROM v_factura.creado_por THEN
    RAISE EXCEPTION 'la factura la carga a la cuenta quien la emitió'
      USING ERRCODE = '23514', CONSTRAINT = 'factura_cargada_emisor';
  END IF;
  IF NEW.resultado = 'SIN_EFECTO' THEN
    -- Solo condiciones que no cambian: el origen y el receptor de un comprobante no se modifican. Otro motivo lo rechaza el CHECK de la tabla.
    IF (NEW.motivo_sin_efecto = 'ORIGEN_NO_MANUAL' AND v_factura.origen_tipo = 'MANUAL')
       OR (NEW.motivo_sin_efecto = 'SIN_CLIENTE' AND v_factura.receptor_parte_id IS NOT NULL) THEN
      RAISE EXCEPTION 'la marca sin efecto solo vale si la condición que dice el motivo no puede cambiar'
        USING ERRCODE = '23514', CONSTRAINT = 'factura_cargada_motivo_permanente';
    END IF;
    RETURN NEW;
  END IF;
  IF v_factura.moneda IS DISTINCT FROM 'ARS' OR v_factura.estado IS DISTINCT FROM 'AUTORIZADO' OR v_factura.origen_tipo IS DISTINCT FROM 'MANUAL' OR v_factura.receptor_parte_id IS NULL OR v_factura.total IS DISTINCT FROM NEW.importe THEN
    RAISE EXCEPTION 'la factura cargada tiene que estar en pesos, autorizada, ser emitida a mano, tener cliente y cargarse por su total'
      USING ERRCODE = '23514', CONSTRAINT = 'factura_cargada_factura_valida';
  END IF;
  SELECT a.sentido, a.clase, a.naturaleza, a.importe, a.parte_id, a.origen_tipo, a.origen_id, a.origen_orden, a.registrado_por INTO v_asiento
    FROM public.asiento_de_saldo a WHERE a.empresa_id = NEW.empresa_id AND a.id = NEW.asiento_id;
  IF NOT FOUND OR v_asiento.sentido IS DISTINCT FROM 'A_COBRAR' OR v_asiento.clase IS DISTINCT FROM 'CARGO_DE_FACTURA_A_CUENTA' OR v_asiento.naturaleza IS DISTINCT FROM 'ORIGINAL'
     OR v_asiento.importe IS DISTINCT FROM NEW.importe OR v_asiento.parte_id IS DISTINCT FROM v_factura.receptor_parte_id OR v_asiento.registrado_por IS DISTINCT FROM NEW.cargada_por
     OR v_asiento.origen_tipo IS DISTINCT FROM 'fiscal.comprobante' OR v_asiento.origen_id IS DISTINCT FROM NEW.comprobante_id OR v_asiento.origen_orden IS DISTINCT FROM 1 THEN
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
