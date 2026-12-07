-- 0135_salida_de_dinero_con_gasto: la MARCA «Esa salida ya tiene factura» (Compras, tramo GS-MARCA; diseño «Gastos y compra de servicios» §5.3; decisiones del dueño del 03 y 04/12/2026).
-- Una «Salida de dinero» de Caja con rubro y el gasto que llega después con su factura son el MISMO dinero: para que el informe de gasto no lo cuente dos veces, una persona MARCA la salida contra el gasto (no hay
-- vínculo automático) y la salida marcada sale del total. La marca deja quién, cuándo y por qué, y se anula con un registro espejo (nada se borra). La salida de Caja no se toca: la marca vive acá, no en `movimiento_de_dinero`.
--
-- ADITIVA: dos tablas nuevas y sus funciones; no cambia ninguna tabla ni dato existentes (el código de antes la ignora).
--  * `salida_de_dinero_con_gasto` (SOLO INSERCIÓN, sin TRUNCATE): un acto `MARCA` (salida + gasto + motivo) o su espejo `ANULACION` (`anula_a` = la marca que anula, UNA sola vez: única `(empresa, anula_a)`). Idempotente
--    por clave (única por empresa) y huella. El motivo es obligatorio en las dos.
--  * `salida_marcada` (derivada, `(empresa_id, salida_id)` PK): la marca VIGENTE de cada salida. La escribe SOLO un disparador (alta al insertar una MARCA, baja al insertar su ANULACION; guardia por profundidad como las
--    derivadas del libro, 0092): «una marca vigente por salida» la impone la clave primaria de la base, no un `if` (el rol de la aplicación no puede tomar un `FOR UPDATE` sobre una tabla que solo lee, así que la exclusión no
--    puede ser un bloqueo de fila). Dos marcas a la vez de la misma salida: gana una y la otra choca con `salida_marcada_pkey`.
--  * Reglas de la base: la marca es de una SALIDA con rubro (el gasto menor y «otro») que NO esté anulada y de un GASTO que NO esté anulado; la anulación apunta a una MARCA de la misma salida y del mismo gasto. Anular el
--    gasto después NO toca la marca (la regla de lectura es del informe: una salida deja de contarse solo si su marca vigente apunta a un gasto no anulado).
--  * PRIVILEGIOS MÍNIMOS: la aplicación lee y agrega por columna; en la derivada además borra (la baja), y solo el disparador la escribe. RLS por empresa.
-- Reversión aparte y revisada: `migraciones/reversiones/0135_revertir_salida_de_dinero_con_gasto.sql` (FRENA si hay marcas: perderlas devolvería esas salidas al informe sin dejar rastro de quién las marcó).
-- DEPENDE de 0091 y 0134 (la salida con rubro) y de 0129 (el gasto); se comprueba al empezar. Probada por `test/integracion/compras-salida-con-gasto-migracion.test.ts`.

DO $$
BEGIN
  IF to_regclass('public.movimiento_de_dinero') IS NULL OR to_regclass('public.comprobante_de_proveedor') IS NULL OR to_regclass('public.movimiento_caja') IS NULL THEN
    RAISE EXCEPTION '0135 necesita la salida de dinero (0091) y el comprobante del proveedor aplicados antes' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'movimiento_de_dinero' AND column_name = 'rubro_id') THEN
    RAISE EXCEPTION '0135 necesita 0134 (la salida de dinero con rubro y sucursal) aplicada antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.salida_de_dinero_con_gasto') IS NOT NULL OR to_regclass('public.salida_marcada') IS NOT NULL THEN
    RAISE EXCEPTION 'la marca de una salida nace en 0135: salida_de_dinero_con_gasto o salida_marcada ya existen (alguien las creó a mano); hay que revisarlas antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE salida_de_dinero_con_gasto (
  empresa_id         uuid NOT NULL REFERENCES empresa (id),
  id                 uuid NOT NULL DEFAULT gen_random_uuid(),
  salida_id          uuid NOT NULL,
  comprobante_id     uuid NOT NULL,
  acto               text NOT NULL CONSTRAINT salida_de_dinero_con_gasto_acto_ck CHECK (acto IN ('MARCA', 'ANULACION')),
  anula_a            uuid,
  motivo             text NOT NULL CONSTRAINT salida_de_dinero_con_gasto_motivo_ck CHECK (texto_de_catalogo_valido(motivo, 500)),
  clave_idempotencia text NOT NULL CONSTRAINT salida_de_dinero_con_gasto_clave_ck CHECK (clave_idempotencia ~ '^[A-Za-z0-9_-]{16,128}$'),
  huella             text NOT NULL CONSTRAINT salida_de_dinero_con_gasto_huella_ck CHECK (huella ~ '^[0-9a-f]{64}$'),
  registrado_por     uuid NOT NULL REFERENCES persona (id),
  registrado_en      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT salida_de_dinero_con_gasto_pkey PRIMARY KEY (empresa_id, id),
  CONSTRAINT salida_de_dinero_con_gasto_clave_uk UNIQUE (empresa_id, clave_idempotencia),
  -- Una marca se anula UNA sola vez (varias filas con `anula_a` nulo, las marcas, no chocan entre sí).
  CONSTRAINT salida_de_dinero_con_gasto_anula_a_uk UNIQUE (empresa_id, anula_a),
  CONSTRAINT salida_de_dinero_con_gasto_salida_fkey FOREIGN KEY (empresa_id, salida_id) REFERENCES movimiento_de_dinero (empresa_id, id),
  CONSTRAINT salida_de_dinero_con_gasto_comprobante_fkey FOREIGN KEY (comprobante_id, empresa_id) REFERENCES comprobante_de_proveedor (id, empresa_id),
  CONSTRAINT salida_de_dinero_con_gasto_anula_fkey FOREIGN KEY (empresa_id, anula_a) REFERENCES salida_de_dinero_con_gasto (empresa_id, id),
  -- Forma por acto: una MARCA no anula nada; una ANULACION anula una marca.
  CONSTRAINT salida_de_dinero_con_gasto_forma_ck CHECK ((acto = 'MARCA') = (anula_a IS NULL))
);
CREATE INDEX salida_de_dinero_con_gasto_salida_ix ON salida_de_dinero_con_gasto (empresa_id, salida_id);
CREATE INDEX salida_de_dinero_con_gasto_comprobante_ix ON salida_de_dinero_con_gasto (empresa_id, comprobante_id);

-- La marca de cada salida (derivada): UNA fila por salida (clave primaria); `vigente` pasa a falso al anular la marca y la fila se reusa si se marca de nuevo. Nada se borra.
CREATE TABLE salida_marcada (
  empresa_id uuid NOT NULL REFERENCES empresa (id),
  salida_id  uuid NOT NULL,
  marca_id   uuid NOT NULL,
  vigente    boolean NOT NULL DEFAULT true,
  CONSTRAINT salida_marcada_pkey PRIMARY KEY (empresa_id, salida_id),
  CONSTRAINT salida_marcada_marca_uk UNIQUE (empresa_id, marca_id),
  CONSTRAINT salida_marcada_salida_fkey FOREIGN KEY (empresa_id, salida_id) REFERENCES movimiento_de_dinero (empresa_id, id),
  CONSTRAINT salida_marcada_marca_fkey FOREIGN KEY (empresa_id, marca_id) REFERENCES salida_de_dinero_con_gasto (empresa_id, id)
);

-- Lo que ninguna restricción de columna ve (otras tablas): la salida y el gasto de una MARCA, y a qué marca apunta una ANULACION.
CREATE FUNCTION salida_de_dinero_con_gasto_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_salida record;
  v_gasto record;
  v_original record;
BEGIN
  IF NEW.acto = 'MARCA' THEN
    SELECT d.sentido, d.rubro_id, d.movimiento_id INTO v_salida
      FROM public.movimiento_de_dinero d WHERE d.id = NEW.salida_id AND d.empresa_id = NEW.empresa_id;
    IF NOT FOUND THEN
      RETURN NEW;                                   -- no existe (o es de otra empresa): lo rechaza la clave foránea compuesta
    END IF;
    IF v_salida.sentido <> 'SALIDA' OR v_salida.rubro_id IS NULL THEN
      RAISE EXCEPTION 'solo se marca una salida de dinero con rubro (gasto menor u otro)'
        USING ERRCODE = '23514', CONSTRAINT = 'salida_de_dinero_con_gasto_salida_invalida';
    END IF;
    IF EXISTS (SELECT 1 FROM public.movimiento_caja a
                WHERE a.empresa_id = NEW.empresa_id AND a.anula_a = v_salida.movimiento_id AND a.clase = 'ANULACION') THEN
      RAISE EXCEPTION 'una salida anulada no se marca'
        USING ERRCODE = '23514', CONSTRAINT = 'salida_de_dinero_con_gasto_salida_anulada';
    END IF;
    SELECT c.naturaleza, c.estado INTO v_gasto
      FROM public.comprobante_de_proveedor c WHERE c.id = NEW.comprobante_id AND c.empresa_id = NEW.empresa_id;
    IF NOT FOUND THEN
      RETURN NEW;                                   -- lo rechaza la clave foránea compuesta
    END IF;
    IF v_gasto.naturaleza <> 'GASTO' THEN
      RAISE EXCEPTION 'una salida se marca contra un gasto'
        USING ERRCODE = '23514', CONSTRAINT = 'salida_de_dinero_con_gasto_solo_de_gasto';
    END IF;
    IF v_gasto.estado = 'ANULADO' THEN
      RAISE EXCEPTION 'una salida no se marca contra un gasto anulado'
        USING ERRCODE = '23514', CONSTRAINT = 'salida_de_dinero_con_gasto_gasto_anulado';
    END IF;
  ELSE
    SELECT m.acto, m.salida_id, m.comprobante_id INTO v_original
      FROM public.salida_de_dinero_con_gasto m WHERE m.id = NEW.anula_a AND m.empresa_id = NEW.empresa_id;
    IF NOT FOUND THEN
      RETURN NEW;                                   -- lo rechaza la clave foránea compuesta
    END IF;
    IF v_original.acto <> 'MARCA' OR v_original.salida_id <> NEW.salida_id OR v_original.comprobante_id <> NEW.comprobante_id THEN
      RAISE EXCEPTION 'la anulación tiene que ser el espejo de una marca de la misma salida y del mismo gasto'
        USING ERRCODE = '23514', CONSTRAINT = 'salida_de_dinero_con_gasto_anulacion_invalida';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

-- La derivada: alta (o reuso de la fila anulada) al insertar una MARCA, `vigente = false` al insertar su ANULACION. Una segunda marca vigente de la misma salida choca con `salida_marcada_pkey`.
CREATE FUNCTION salida_de_dinero_con_gasto_mantener() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_filas integer;
BEGIN
  IF NEW.acto = 'MARCA' THEN
    INSERT INTO public.salida_marcada (empresa_id, salida_id, marca_id, vigente) VALUES (NEW.empresa_id, NEW.salida_id, NEW.id, true)
      ON CONFLICT (empresa_id, salida_id) DO UPDATE SET marca_id = EXCLUDED.marca_id, vigente = true
      WHERE public.salida_marcada.vigente = false;
    GET DIAGNOSTICS v_filas = ROW_COUNT;
    IF v_filas = 0 THEN
      RAISE EXCEPTION 'la salida ya tiene una marca vigente' USING ERRCODE = '23505', CONSTRAINT = 'salida_marcada_pkey';
    END IF;
  ELSE
    UPDATE public.salida_marcada SET vigente = false WHERE empresa_id = NEW.empresa_id AND marca_id = NEW.anula_a;
  END IF;
  RETURN NULL;
END
$$;

-- La guardia: la derivada solo la escribe el disparador de arriba (profundidad >= 2), nunca la aplicación por su cuenta.
CREATE FUNCTION salida_marcada_guardia() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF pg_trigger_depth() < 2 THEN
    RAISE EXCEPTION 'la tabla % la escribe solo la marca de la salida', TG_TABLE_NAME
      USING ERRCODE = '42501', CONSTRAINT = TG_TABLE_NAME || '_solo_por_disparadores';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER salida_de_dinero_con_gasto_validar BEFORE INSERT ON salida_de_dinero_con_gasto
  FOR EACH ROW EXECUTE FUNCTION salida_de_dinero_con_gasto_validar();
CREATE TRIGGER salida_de_dinero_con_gasto_mantener AFTER INSERT ON salida_de_dinero_con_gasto
  FOR EACH ROW EXECUTE FUNCTION salida_de_dinero_con_gasto_mantener();
CREATE TRIGGER salida_de_dinero_con_gasto_solo_insercion BEFORE UPDATE OR DELETE ON salida_de_dinero_con_gasto
  FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER salida_de_dinero_con_gasto_sin_truncate BEFORE TRUNCATE ON salida_de_dinero_con_gasto
  FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER salida_marcada_guardia BEFORE INSERT OR UPDATE OR DELETE ON salida_marcada
  FOR EACH ROW EXECUTE FUNCTION salida_marcada_guardia();
CREATE TRIGGER salida_marcada_sin_truncate BEFORE TRUNCATE ON salida_marcada
  FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

-- Privilegios mínimos y RLS por empresa.
REVOKE ALL ON salida_de_dinero_con_gasto, salida_marcada FROM PUBLIC;
REVOKE ALL ON FUNCTION salida_de_dinero_con_gasto_validar(), salida_de_dinero_con_gasto_mantener(), salida_marcada_guardia() FROM PUBLIC;

GRANT SELECT ON salida_de_dinero_con_gasto, salida_marcada TO pedernal_app;
GRANT INSERT (empresa_id, salida_id, comprobante_id, acto, anula_a, motivo, clave_idempotencia, huella, registrado_por) ON salida_de_dinero_con_gasto TO pedernal_app;
-- Los disparadores corren con los privilegios de la aplicación (sin SECURITY DEFINER): ella recibe el alta y la actualización de la derivada (nunca el borrado); solo la guardia de profundidad impide que las haga por fuera.
GRANT INSERT (empresa_id, salida_id, marca_id, vigente), UPDATE (marca_id, vigente) ON salida_marcada TO pedernal_app;

ALTER TABLE salida_de_dinero_con_gasto ENABLE ROW LEVEL SECURITY;
ALTER TABLE salida_de_dinero_con_gasto FORCE ROW LEVEL SECURITY;
ALTER TABLE salida_marcada ENABLE ROW LEVEL SECURITY;
ALTER TABLE salida_marcada FORCE ROW LEVEL SECURITY;

CREATE POLICY salida_de_dinero_con_gasto_app_leer ON salida_de_dinero_con_gasto FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY salida_de_dinero_con_gasto_app_alta ON salida_de_dinero_con_gasto FOR INSERT TO pedernal_app
  WITH CHECK (
    empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id)
    AND registrado_por IS NOT DISTINCT FROM (SELECT app_persona_id())
  );
CREATE POLICY salida_marcada_app_leer ON salida_marcada FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY salida_marcada_app_alta ON salida_marcada FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY salida_marcada_app_actualizar ON salida_marcada FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
