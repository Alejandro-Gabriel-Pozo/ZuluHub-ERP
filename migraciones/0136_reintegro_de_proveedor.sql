-- 0136_reintegro_de_proveedor: el REINTEGRO DE UN PROVEEDOR (Compras, tramo CP-4a; diseño PR-CP-4, decisiones del dueño del 04/12/2026): cuando un proveedor DEVUELVE plata (saldo a favor, excedente de un pago, anticipo no usado o nota de crédito
-- sin aplicar) y el crédito baja. El asiento `REINTEGRO_DE_PROVEEDOR` (+) del libro de saldos (0092) ya existe y sigue siendo el que cuenta; estas dos tablas guardan lo que el asiento no guarda: por qué medios llegó la plata,
-- en qué fecha, con qué motivo, quién y la huella del pedido (para decidir «repetición» o «clave reutilizada»). NO hay tablas de saldo nuevas: el saldo es el del libro.
--
-- ADITIVA: crea dos tablas nuevas, sus funciones y disparadores, y los privilegios mínimos del rol de la aplicación (leer y agregar). No cambia ninguna tabla, clase ni dato existentes: el código de antes la ignora.
-- Reglas (las de 0133, que es el modelo):
--  * SOLO INSERCIÓN (`solo_insercion`, sin TRUNCATE) en las dos: anular es una fila ESPEJO nueva (`anula_a`, única, con motivo). El rol de la aplicación solo recibe SELECT e INSERT por columna.
--  * `reintegro_de_proveedor`: el importe es LO QUE DEVUELVE el proveedor (> 0, pesos, tope del libro). Un proveedor de la empresa con el rol PROVEEDOR. Fecha del cobro civil y no futura (el «hoy» de la zona de la empresa).
--    El original lleva su motivo; el espejo, el de la anulación. El espejo es del mismo proveedor, fecha e importe que su original, no se anula una anulación y es una sola vez por original.
--  * `medio_de_reintegro`: 1 a 6 líneas, un medio por línea, importe > 0, y la suma es EXACTAMENTE lo reintegrado (disparador diferido, al confirmar). EFECTIVO NO ENTRA: el efectivo espera a que Caja
--    tenga el ingreso de dinero (CP-4b); un reintegro en efectivo nace cerrado también en la base.
--  * Idempotencia: clave única por empresa con la huella del pedido; repetir no duplica.
--  * RLS por empresa (leer, y agregar solo con la empresa operable y siendo la persona del contexto).
--  * Reversión aparte y revisada: `migraciones/reversiones/0136_revertir_reintegro_de_proveedor.sql` (FRENA si ya hay filas: perderlas sería perder reintegros y quién los cargó).
-- DEPENDE de 0001, 0034 (`parte`, `parte_rol`), 0092 (el libro) y 0133 (`pago_a_cuenta_hoy`); se comprueba al empezar.

DO $$
BEGIN
  IF to_regclass('public.asiento_de_saldo') IS NULL OR to_regclass('public.parte_rol') IS NULL OR to_regprocedure('public.pago_a_cuenta_hoy(uuid)') IS NULL THEN
    RAISE EXCEPTION '0136 necesita 0034, 0092 y 0133 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.reintegro_de_proveedor') IS NOT NULL OR to_regclass('public.medio_de_reintegro') IS NOT NULL THEN
    RAISE EXCEPTION 'el reintegro del proveedor nace en 0136: alguna de sus tablas ya existe (alguien la creó a mano); hay que revisarlas antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

-- =============================================================================================
-- 1. El reintegro: cabecera
-- =============================================================================================
CREATE TABLE reintegro_de_proveedor (
  id                  uuid NOT NULL DEFAULT gen_random_uuid(),
  empresa_id          uuid NOT NULL REFERENCES empresa (id),
  proveedor_id        uuid NOT NULL,
  fecha_de_cobro      date NOT NULL CONSTRAINT reintegro_de_proveedor_fecha_ck CHECK (isfinite(fecha_de_cobro)),
  importe             numeric(18,2) NOT NULL CONSTRAINT reintegro_de_proveedor_importe_ck CHECK (importe > 0 AND importe <= 999999999.99),
  moneda              char(3) NOT NULL DEFAULT 'ARS' CONSTRAINT reintegro_de_proveedor_moneda_ck CHECK (moneda = 'ARS'),
  motivo              text CONSTRAINT reintegro_de_proveedor_motivo_ck CHECK (motivo IS NULL OR texto_de_catalogo_valido(motivo, 500)),
  clave_idempotencia  text NOT NULL CONSTRAINT reintegro_de_proveedor_clave_ck CHECK (clave_idempotencia ~ '^[A-Za-z0-9_-]{16,128}$'),
  huella              text NOT NULL CONSTRAINT reintegro_de_proveedor_huella_ck CHECK (huella ~ '^[0-9a-f]{64}$'),
  anula_a             uuid,
  motivo_de_anulacion text CONSTRAINT reintegro_de_proveedor_motivo_de_anulacion_ck CHECK (motivo_de_anulacion IS NULL OR texto_de_catalogo_valido(motivo_de_anulacion, 500)),
  registrado_en       timestamptz NOT NULL DEFAULT now(),
  registrado_por      uuid NOT NULL REFERENCES persona (id),
  CONSTRAINT reintegro_de_proveedor_pkey PRIMARY KEY (id),
  CONSTRAINT reintegro_de_proveedor_id_empresa_uk UNIQUE (id, empresa_id),
  -- Ancla de la clave foránea del espejo: se anula en el mismo proveedor.
  CONSTRAINT reintegro_de_proveedor_ancla_uk UNIQUE (id, empresa_id, proveedor_id),
  CONSTRAINT reintegro_de_proveedor_clave_uk UNIQUE (empresa_id, clave_idempotencia),
  -- El espejo es UNA sola vez (no parcial: con NULL en `anula_a` varios originales conviven).
  CONSTRAINT reintegro_de_proveedor_anula_uk UNIQUE (empresa_id, anula_a),
  CONSTRAINT reintegro_de_proveedor_proveedor_fkey FOREIGN KEY (proveedor_id, empresa_id) REFERENCES parte (id, empresa_id),
  CONSTRAINT reintegro_de_proveedor_anula_fkey FOREIGN KEY (anula_a, empresa_id, proveedor_id) REFERENCES reintegro_de_proveedor (id, empresa_id, proveedor_id),
  -- El original lleva su motivo y no el de anulación; el espejo, al revés. Un reintegro no se anula a sí mismo.
  CONSTRAINT reintegro_de_proveedor_espejo_ck CHECK ((anula_a IS NULL) = (motivo_de_anulacion IS NULL) AND (anula_a IS NULL) = (motivo IS NOT NULL) AND anula_a IS DISTINCT FROM id)
);
-- Los reintegros de un proveedor, del más reciente al más viejo.
CREATE INDEX reintegro_de_proveedor_proveedor_ix ON reintegro_de_proveedor (empresa_id, proveedor_id, fecha_de_cobro, id);

-- =============================================================================================
-- 2. Los medios con que llegó la plata (misma forma que `medio_de_pago_a_proveedor`, 0133, SIN efectivo)
-- =============================================================================================
CREATE TABLE medio_de_reintegro (
  empresa_id    uuid NOT NULL REFERENCES empresa (id),
  reintegro_id  uuid NOT NULL,
  numero        integer NOT NULL CONSTRAINT medio_de_reintegro_numero_ck CHECK (numero BETWEEN 1 AND 6),
  medio         text NOT NULL CONSTRAINT medio_de_reintegro_medio_ck CHECK (medio IN ('TARJETA_DEBITO', 'TARJETA_CREDITO', 'TRANSFERENCIA', 'QR', 'OTRO')),
  importe       numeric(18,2) NOT NULL CONSTRAINT medio_de_reintegro_importe_ck CHECK (importe > 0 AND importe <= 999999999.99),
  CONSTRAINT medio_de_reintegro_pkey PRIMARY KEY (empresa_id, reintegro_id, numero),
  CONSTRAINT medio_de_reintegro_uno_por_medio_uk UNIQUE (empresa_id, reintegro_id, medio),
  CONSTRAINT medio_de_reintegro_reintegro_fkey FOREIGN KEY (reintegro_id, empresa_id) REFERENCES reintegro_de_proveedor (id, empresa_id)
);

-- =============================================================================================
-- 3. Funciones y disparadores
-- =============================================================================================
-- Alta de un reintegro (BEFORE INSERT): fecha no futura, proveedor con el rol PROVEEDOR (y no anonimizado) y, en el espejo, el original con sus mismos datos.
CREATE FUNCTION reintegro_de_proveedor_valido() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_estado text;
  v_original record;
BEGIN
  IF NEW.fecha_de_cobro > public.pago_a_cuenta_hoy(NEW.empresa_id) THEN
    RAISE EXCEPTION 'la fecha del cobro no puede ser futura' USING ERRCODE = '23514', CONSTRAINT = 'reintegro_de_proveedor_fecha_futura';
  END IF;
  IF NEW.anula_a IS NULL THEN
    SELECT p.estado INTO v_estado FROM public.parte p WHERE p.id = NEW.proveedor_id AND p.empresa_id = NEW.empresa_id;
    IF FOUND THEN
      IF v_estado = 'ANONIMIZADA' THEN
        RAISE EXCEPTION 'una parte anonimizada no admite reintegros' USING ERRCODE = '23514', CONSTRAINT = 'reintegro_de_proveedor_parte_anonimizada';
      END IF;
      IF NOT EXISTS (SELECT 1 FROM public.parte_rol r WHERE r.empresa_id = NEW.empresa_id AND r.parte_id = NEW.proveedor_id AND r.rol = 'PROVEEDOR') THEN
        RAISE EXCEPTION 'el reintegro es de un proveedor' USING ERRCODE = '23514', CONSTRAINT = 'reintegro_de_proveedor_no_es_proveedor';
      END IF;
    END IF;                                          -- sin la parte lo rechaza la clave foránea compuesta
  ELSE
    SELECT o.anula_a, o.importe, o.fecha_de_cobro INTO v_original
      FROM public.reintegro_de_proveedor o WHERE o.id = NEW.anula_a AND o.empresa_id = NEW.empresa_id;
    IF FOUND AND (v_original.anula_a IS NOT NULL OR v_original.importe <> NEW.importe OR v_original.fecha_de_cobro <> NEW.fecha_de_cobro) THEN
      RAISE EXCEPTION 'el espejo tiene que ser el reintegro original con sus mismos datos, y no se anula una anulación'
        USING ERRCODE = '23514', CONSTRAINT = 'reintegro_de_proveedor_espejo_invalido';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

-- Los medios: solo de un reintegro original y de la MISMA transacción que su reintegro (nadie agrega medios a un reintegro ya confirmado).
CREATE FUNCTION medio_de_reintegro_en_la_transaccion_del_reintegro() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_ok boolean;
BEGIN
  SELECT r.registrado_en = now() AND r.anula_a IS NULL INTO v_ok
    FROM public.reintegro_de_proveedor r WHERE r.id = NEW.reintegro_id AND r.empresa_id = NEW.empresa_id;
  IF v_ok IS NOT TRUE THEN
    RAISE EXCEPTION 'el medio solo entra en la transacción de su reintegro, y no en un espejo' USING ERRCODE = '23514', CONSTRAINT = 'medio_de_reintegro_cabecera_confirmada';
  END IF;
  RETURN NEW;
END
$$;

-- AL CONFIRMAR: todo reintegro original tiene medios y su suma es EXACTAMENTE lo reintegrado. Corre desde la cabecera (un reintegro sin ningún medio no se confirma) y desde cada línea.
CREATE FUNCTION reintegro_de_proveedor_verificar_medios() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_reintegro uuid;
  v_importe numeric;
  v_espejo uuid;
  v_suma numeric;
  v_n integer;
BEGIN
  IF TG_TABLE_NAME = 'reintegro_de_proveedor' THEN
    v_reintegro := NEW.id;
  ELSE
    v_reintegro := NEW.reintegro_id;
  END IF;
  SELECT r.importe, r.anula_a INTO v_importe, v_espejo
    FROM public.reintegro_de_proveedor r WHERE r.id = v_reintegro AND r.empresa_id = NEW.empresa_id;
  IF NOT FOUND OR v_espejo IS NOT NULL THEN
    RETURN NULL;                                     -- el espejo no lleva medios (lo impide el disparador de la línea)
  END IF;
  SELECT coalesce(sum(m.importe), 0), count(*) INTO v_suma, v_n
    FROM public.medio_de_reintegro m WHERE m.reintegro_id = v_reintegro AND m.empresa_id = NEW.empresa_id;
  IF v_n = 0 OR v_suma <> v_importe THEN
    RAISE EXCEPTION 'la suma de los medios no es lo reintegrado' USING ERRCODE = '23514', CONSTRAINT = 'medio_de_reintegro_suma_ck';
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER reintegro_de_proveedor_validar BEFORE INSERT ON reintegro_de_proveedor
  FOR EACH ROW EXECUTE FUNCTION reintegro_de_proveedor_valido();
CREATE CONSTRAINT TRIGGER reintegro_de_proveedor_medios AFTER INSERT ON reintegro_de_proveedor
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION reintegro_de_proveedor_verificar_medios();
CREATE TRIGGER medio_de_reintegro_cabecera BEFORE INSERT ON medio_de_reintegro
  FOR EACH ROW EXECUTE FUNCTION medio_de_reintegro_en_la_transaccion_del_reintegro();
CREATE CONSTRAINT TRIGGER medio_de_reintegro_verificar AFTER INSERT ON medio_de_reintegro
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION reintegro_de_proveedor_verificar_medios();

CREATE TRIGGER reintegro_de_proveedor_solo_insercion BEFORE UPDATE OR DELETE ON reintegro_de_proveedor
  FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER reintegro_de_proveedor_sin_truncate BEFORE TRUNCATE ON reintegro_de_proveedor
  FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER medio_de_reintegro_solo_insercion BEFORE UPDATE OR DELETE ON medio_de_reintegro
  FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER medio_de_reintegro_sin_truncate BEFORE TRUNCATE ON medio_de_reintegro
  FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

-- =============================================================================================
-- 4. Privilegios mínimos y seguridad por fila
-- =============================================================================================
REVOKE ALL ON reintegro_de_proveedor, medio_de_reintegro FROM PUBLIC;
REVOKE ALL ON FUNCTION reintegro_de_proveedor_valido(), medio_de_reintegro_en_la_transaccion_del_reintegro(), reintegro_de_proveedor_verificar_medios() FROM PUBLIC;

GRANT SELECT ON reintegro_de_proveedor, medio_de_reintegro TO pedernal_app;
GRANT INSERT (id, empresa_id, proveedor_id, fecha_de_cobro, importe, motivo, clave_idempotencia, huella, anula_a, motivo_de_anulacion, registrado_por)
  ON reintegro_de_proveedor TO pedernal_app;
GRANT INSERT (empresa_id, reintegro_id, numero, medio, importe) ON medio_de_reintegro TO pedernal_app;

ALTER TABLE reintegro_de_proveedor ENABLE ROW LEVEL SECURITY;
ALTER TABLE reintegro_de_proveedor FORCE ROW LEVEL SECURITY;
ALTER TABLE medio_de_reintegro ENABLE ROW LEVEL SECURITY;
ALTER TABLE medio_de_reintegro FORCE ROW LEVEL SECURITY;

CREATE POLICY reintegro_de_proveedor_app_leer ON reintegro_de_proveedor FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY reintegro_de_proveedor_app_alta ON reintegro_de_proveedor FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND registrado_por IS NOT DISTINCT FROM (SELECT app_persona_id()));
CREATE POLICY medio_de_reintegro_app_leer ON medio_de_reintegro FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY medio_de_reintegro_app_alta ON medio_de_reintegro FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
