-- 0211_compensacion_entre_cuentas: C (dueño, 18/12/2026; DEC-CCL-023): una parte que es cliente Y proveedor (EPEN) le debe a la empresa y la empresa le debe a ella; compensar baja los dos saldos por el MISMO importe,
-- factura contra factura, total o parcial, sin mover caja. El libro de saldos no cruza sentidos (la FK de `imputacion_de_saldo` ancla parte y sentido): por eso la compensación son DOS asientos de clase COMPENSACION
-- (uno A_COBRAR y uno A_PAGAR, ambos negativos), cada uno imputado a los cargos elegidos de su lado, y UNA fila de esta tabla que los une, con quién, cuándo y la referencia (acta, expediente) en texto libre acotado.
--
-- Es ADITIVA: siembra dos clases, crea UNA tabla nueva y tres disparadores; no cambia filas ni restricciones existentes. Reglas: solo inserción (nadie recibe UPDATE ni DELETE y los disparadores los frenan aun al dueño),
--   INSERT por columna, RLS activa y FORZADA con una política por comando, toda única con `empresa_id`, claves foráneas COMPUESTAS, `id` con `uuidv7()` (CLAUDE.md, desde 0180), ninguna función SECURITY DEFINER,
--   `search_path` fijo, tablas con `public.` y toda comparación con `IS DISTINCT FROM` (un NULL no deja pasar un estado inválido).
-- Cerraduras de la base (no confía en que el caso de uso lo haya mirado): la fila la inserta la persona del contexto; los dos asientos son los de ESA compensación (sentido, clase COMPENSACION, naturaleza ORIGINAL, misma parte,
--   por el mismo importe, origen = su clave y órden 1 o 2); una compensación NO se anula de un solo lado (diferido al commit: o están los dos espejos o ninguno); y una imputación de una compensación NO se deshace suelta
--   (diferido: solo si la propia compensación queda anulada en la misma transacción). Así anular una factura compensada se rechaza: primero se anula la compensación.
-- Reversión: `migraciones/reversiones/0211_revertir_compensacion_entre_cuentas.sql` — FRENA si hay compensaciones o asientos de la clase.
-- DEPENDE de 0092 (libro de saldos). Solo corre contra el Postgres local de las pruebas; nunca contra Neon (la aplica `migrar.yml`).

DO $$
BEGIN
  IF to_regclass('public.asiento_de_saldo') IS NULL OR to_regclass('public.imputacion_de_saldo') IS NULL OR to_regclass('public.clase_de_asiento') IS NULL
     OR to_regprocedure('pg_catalog.uuidv7()') IS NULL OR to_regprocedure('public.solo_insercion()') IS NULL THEN
    RAISE EXCEPTION '0211 necesita 0092 y las funciones de contexto aplicadas antes y Postgres 18 (uuidv7)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.compensacion_de_saldo') IS NOT NULL THEN
    RAISE EXCEPTION 'la compensación nace en 0211: la tabla ya existe (alguien la creó a mano); hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

-- ---------------------------------------------------------------------------------------------
-- 1. Las clases: la compensación baja lo que se debe de cada lado, no vence
-- ---------------------------------------------------------------------------------------------
ALTER TABLE clase_de_asiento NO FORCE ROW LEVEL SECURITY;
INSERT INTO clase_de_asiento (sentido, clase, signo, exige_detalle, admite_vencimiento) VALUES
  ('A_COBRAR', 'COMPENSACION', '-', false, false),
  ('A_PAGAR', 'COMPENSACION', '-', false, false)
ON CONFLICT (sentido, clase) DO NOTHING;
ALTER TABLE clase_de_asiento FORCE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------------------------
-- 2. La compensación: la fila que une los dos asientos
-- ---------------------------------------------------------------------------------------------
CREATE TABLE compensacion_de_saldo (
  id                  uuid NOT NULL DEFAULT uuidv7(),
  empresa_id          uuid NOT NULL,
  clave               uuid NOT NULL,                 -- la que manda la pantalla: idempotencia del pedido y `origen_id` de los dos asientos
  parte_id            uuid NOT NULL,
  importe             numeric(18,2) NOT NULL,        -- lo que baja cada lado
  moneda              char(3) NOT NULL DEFAULT 'ARS',
  referencia          text,                          -- acta, expediente: texto libre acotado; opcional
  huella              text NOT NULL,                 -- el contenido del pedido: con la clave decide si un reintento es el mismo pedido
  asiento_a_cobrar_id uuid NOT NULL,
  asiento_a_pagar_id  uuid NOT NULL,
  registrada_por      uuid NOT NULL,
  registrada_en       timestamptz NOT NULL,          -- el `ahora` de la aplicación, no now()
  creado_en           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT compensacion_pkey PRIMARY KEY (empresa_id, id),
  CONSTRAINT compensacion_clave_uk UNIQUE (empresa_id, clave),
  CONSTRAINT compensacion_asiento_a_cobrar_uk UNIQUE (empresa_id, asiento_a_cobrar_id),
  CONSTRAINT compensacion_asiento_a_pagar_uk UNIQUE (empresa_id, asiento_a_pagar_id),
  CONSTRAINT compensacion_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT compensacion_parte_fkey FOREIGN KEY (parte_id, empresa_id) REFERENCES parte (id, empresa_id),
  CONSTRAINT compensacion_asiento_a_cobrar_fkey FOREIGN KEY (empresa_id, asiento_a_cobrar_id) REFERENCES asiento_de_saldo (empresa_id, id),
  CONSTRAINT compensacion_asiento_a_pagar_fkey FOREIGN KEY (empresa_id, asiento_a_pagar_id) REFERENCES asiento_de_saldo (empresa_id, id),
  CONSTRAINT compensacion_persona_fkey FOREIGN KEY (registrada_por) REFERENCES persona (id),
  CONSTRAINT compensacion_moneda_ck CHECK (moneda = 'ARS'),
  CONSTRAINT compensacion_importe_ck CHECK (importe > 0 AND importe <= 999999999.99),
  CONSTRAINT compensacion_asientos_distintos_ck CHECK (asiento_a_cobrar_id <> asiento_a_pagar_id),
  -- Mismo texto que el `detalle` del libro (`asiento_de_saldo_detalle_ck`): la primitiva es la misma (`detalleDesdeTexto`) y una prueba compara las dos.
  CONSTRAINT compensacion_referencia_ck CHECK (
    referencia IS NULL OR (
      referencia = btrim(referencia) AND referencia !~ ' {2}' AND char_length(referencia) BETWEEN 1 AND 500
      AND referencia ~ '^[A-Za-zÀ-ÖØ-öø-ÿ0-9 .,;:!?¿¡()/%$#&''"°ºª+*_-]+$'
    )
  ),
  CONSTRAINT compensacion_huella_ck CHECK (huella ~ '^[0-9a-f]{64}$')
);
CREATE INDEX compensacion_parte_ix ON compensacion_de_saldo (empresa_id, parte_id, registrada_en, id);

-- Lo que la base verifica al insertar: quién la registra y que los dos asientos sean los de ESTA compensación.
CREATE FUNCTION compensacion_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_lado record;
  v_sentido text;
BEGIN
  IF NEW.registrada_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la compensación la registra la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'compensacion_persona_del_contexto';
  END IF;
  FOREACH v_sentido IN ARRAY ARRAY['A_COBRAR', 'A_PAGAR'] LOOP
    SELECT a.sentido, a.clase, a.naturaleza, a.importe, a.parte_id, a.origen_tipo, a.origen_id, a.origen_orden, a.registrado_por INTO v_lado
      FROM public.asiento_de_saldo a
     WHERE a.empresa_id = NEW.empresa_id
       AND a.id = CASE WHEN v_sentido = 'A_COBRAR' THEN NEW.asiento_a_cobrar_id ELSE NEW.asiento_a_pagar_id END;
    IF NOT FOUND OR v_lado.sentido IS DISTINCT FROM v_sentido OR v_lado.clase IS DISTINCT FROM 'COMPENSACION'
       OR v_lado.naturaleza IS DISTINCT FROM 'ORIGINAL' OR v_lado.importe IS DISTINCT FROM -NEW.importe
       OR v_lado.parte_id IS DISTINCT FROM NEW.parte_id OR v_lado.registrado_por IS DISTINCT FROM NEW.registrada_por
       OR v_lado.origen_tipo IS DISTINCT FROM 'cuenta_corriente.compensacion' OR v_lado.origen_id IS DISTINCT FROM NEW.clave
       OR v_lado.origen_orden IS DISTINCT FROM (CASE WHEN v_sentido = 'A_COBRAR' THEN 1 ELSE 2 END) THEN
      RAISE EXCEPTION 'los dos asientos tienen que ser los de ESTA compensación, de la misma parte y por el mismo importe'
        USING ERRCODE = '23514', CONSTRAINT = 'compensacion_asiento_valido';
    END IF;
  END LOOP;
  RETURN NEW;
END
$$;
CREATE TRIGGER compensacion_validar BEFORE INSERT ON compensacion_de_saldo FOR EACH ROW EXECUTE FUNCTION compensacion_validar();

-- Solo inserción, aun para el dueño de la base.
CREATE TRIGGER compensacion_solo_insercion BEFORE UPDATE OR DELETE ON compensacion_de_saldo FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER compensacion_sin_truncate BEFORE TRUNCATE ON compensacion_de_saldo FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

-- Privilegios: lectura e INSERT por columna; nadie recibe UPDATE ni DELETE. Solo la aplicación.
REVOKE ALL ON compensacion_de_saldo FROM PUBLIC;
GRANT SELECT ON compensacion_de_saldo TO pedernal_app;
GRANT INSERT (empresa_id, clave, parte_id, importe, moneda, referencia, huella, asiento_a_cobrar_id, asiento_a_pagar_id, registrada_por, registrada_en)
  ON compensacion_de_saldo TO pedernal_app;

ALTER TABLE compensacion_de_saldo ENABLE ROW LEVEL SECURITY;
ALTER TABLE compensacion_de_saldo FORCE ROW LEVEL SECURITY;
CREATE POLICY compensacion_app_leer ON compensacion_de_saldo FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY compensacion_app_alta ON compensacion_de_saldo FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));

-- ---------------------------------------------------------------------------------------------
-- 3. Una compensación no se anula de un solo lado ni se deshace suelta (diferidas al commit)
-- ---------------------------------------------------------------------------------------------
-- Anular un asiento de COMPENSACION exige que esté anulado el del otro lado al confirmar: o están los dos espejos o ninguno.
CREATE FUNCTION compensacion_se_anula_entera() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_compensacion record;
  v_otro uuid;
BEGIN
  SELECT c.asiento_a_cobrar_id, c.asiento_a_pagar_id INTO v_compensacion
    FROM public.compensacion_de_saldo c
   WHERE c.empresa_id = NEW.empresa_id AND NEW.anula_a IN (c.asiento_a_cobrar_id, c.asiento_a_pagar_id);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'un asiento de compensación sin su compensación no se anula'
      USING ERRCODE = '23514', CONSTRAINT = 'compensacion_se_anula_entera';
  END IF;
  v_otro := CASE WHEN NEW.anula_a IS NOT DISTINCT FROM v_compensacion.asiento_a_cobrar_id
                 THEN v_compensacion.asiento_a_pagar_id ELSE v_compensacion.asiento_a_cobrar_id END;
  IF NOT EXISTS (SELECT 1 FROM public.asiento_de_saldo a WHERE a.empresa_id = NEW.empresa_id AND a.anula_a = v_otro) THEN
    RAISE EXCEPTION 'una compensación se anula entera: los dos lados o ninguno'
      USING ERRCODE = '23514', CONSTRAINT = 'compensacion_se_anula_entera';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER compensacion_se_anula_entera AFTER INSERT ON asiento_de_saldo
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.naturaleza = 'ANULACION' AND NEW.clase = 'COMPENSACION')
  EXECUTE FUNCTION compensacion_se_anula_entera();

-- Deshacer una imputación cuyo saldante es una COMPENSACION solo vale si esa compensación queda anulada en la misma transacción (así se rechaza anular una factura compensada).
CREATE FUNCTION compensacion_no_se_deshace_suelta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF EXISTS (SELECT 1 FROM public.asiento_de_saldo s
              WHERE s.empresa_id = NEW.empresa_id AND s.id = NEW.saldante_id AND s.clase = 'COMPENSACION' AND s.naturaleza = 'ORIGINAL')
     AND NOT EXISTS (SELECT 1 FROM public.asiento_de_saldo e WHERE e.empresa_id = NEW.empresa_id AND e.anula_a = NEW.saldante_id) THEN
    RAISE EXCEPTION 'una compensación no se deshace suelta: primero se anula la compensación'
      USING ERRCODE = '23514', CONSTRAINT = 'compensacion_no_se_deshace_suelta';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER compensacion_no_se_deshace_suelta AFTER INSERT ON imputacion_de_saldo
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.importe < 0)
  EXECUTE FUNCTION compensacion_no_se_deshace_suelta();
