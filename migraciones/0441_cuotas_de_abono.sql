-- 0441_cuotas_de_abono: la CUOTA de un abono y su COBRO (pieza 6 de Turnos; plan aprobado por el orquestador el 01/01/2027; DEC-RES-193, SUPUESTO).
-- Dos tablas nuevas. Toca dos cosas existentes, las dos solo agregan controles: la baja de `abono` (no puede dejar afuera un mes ya cobrado) y `ticket` (no puede quedar anulado con un cobro de cuota vigente).
--
--  * `cuota_de_abono`: un mes de un abono, con el importe congelado al generarla. Una por abono y mes (idempotencia de «generar»). Solo se ajusta el importe, con motivo y mientras no esté cobrada.
--  * `cobro_de_cuota`: la cuota cobrada con un ticket de venta. Una sola vigente por cuota. No se borra: al anular el ticket se anula el cobro, en la misma transacción, y la cuota queda otra vez sin cobrar.
--  * Orden de bloqueos: cobrar toma abono → cuota → ticket; dar de baja toma solo el abono; anular toma ticket → cobro. Ninguno toma en el orden inverso de otro.
--  * Ninguna función SECURITY DEFINER; `search_path` fijo. RLS activa y forzada; solo la aplicación; INSERT y UPDATE por columna.
--  * Reversión: `migraciones/reversiones/0441_revertir_cuotas_de_abono.sql`. FRENA (55000) si hay alguna cuota.

DO $$
BEGIN
  IF to_regclass('public.abono') IS NULL OR to_regclass('public.ticket') IS NULL
     OR (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'abono' AND column_name IN ('desde_mes', 'hasta_mes')) <> 2 THEN
    RAISE EXCEPTION '0441 necesita 0028 y 0440 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.cuota_de_abono') IS NOT NULL OR to_regclass('public.cobro_de_cuota') IS NOT NULL THEN
    RAISE EXCEPTION 'las tablas de cuotas ya existen: hay que revisarlas antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE cuota_de_abono (
  id               uuid NOT NULL DEFAULT uuidv7(),
  empresa_id       uuid NOT NULL,
  sucursal_id      uuid NOT NULL,
  abono_id         uuid NOT NULL,
  mes              date NOT NULL,
  moneda           text NOT NULL DEFAULT 'ARS',
  importe          numeric(18,2) NOT NULL,
  motivo_de_ajuste text,
  generada_por     uuid NOT NULL,
  generada_en      timestamptz NOT NULL,          -- el `ahora` de la aplicación
  creada_en        timestamptz NOT NULL DEFAULT now(),
  version          integer NOT NULL DEFAULT 1,
  CONSTRAINT cuota_de_abono_pkey PRIMARY KEY (id),
  CONSTRAINT cuota_de_abono_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT cuota_de_abono_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT cuota_de_abono_mes_uk UNIQUE (empresa_id, abono_id, mes),
  CONSTRAINT cuota_de_abono_abono_fkey FOREIGN KEY (abono_id, empresa_id) REFERENCES abono (id, empresa_id),
  CONSTRAINT cuota_de_abono_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES sucursal (id, empresa_id),
  CONSTRAINT cuota_de_abono_generada_por_fkey FOREIGN KEY (generada_por) REFERENCES persona (id),
  CONSTRAINT cuota_de_abono_mes_ck CHECK (mes BETWEEN date '2000-01-01' AND date '2200-12-01' AND EXTRACT(DAY FROM mes) = 1),
  CONSTRAINT cuota_de_abono_moneda_ck CHECK (moneda = 'ARS'),
  CONSTRAINT cuota_de_abono_importe_ck CHECK (importe > 0 AND importe < 1000000000),
  CONSTRAINT cuota_de_abono_motivo_ck CHECK (motivo_de_ajuste IS NULL OR (motivo_de_ajuste = btrim(motivo_de_ajuste) AND char_length(motivo_de_ajuste) BETWEEN 1 AND 200))
);

CREATE TABLE cobro_de_cuota (
  id          uuid NOT NULL DEFAULT uuidv7(),
  empresa_id  uuid NOT NULL,
  cuota_id    uuid NOT NULL,
  ticket_id   uuid NOT NULL,
  cobrado_por uuid NOT NULL,
  cobrado_en  timestamptz NOT NULL,
  creado_en   timestamptz NOT NULL DEFAULT now(),
  anulado_por uuid,
  anulado_en  timestamptz,
  CONSTRAINT cobro_de_cuota_pkey PRIMARY KEY (id),
  CONSTRAINT cobro_de_cuota_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT cobro_de_cuota_ticket_uk UNIQUE (empresa_id, ticket_id),
  CONSTRAINT cobro_de_cuota_cuota_fkey FOREIGN KEY (cuota_id, empresa_id) REFERENCES cuota_de_abono (id, empresa_id),
  CONSTRAINT cobro_de_cuota_ticket_fkey FOREIGN KEY (ticket_id, empresa_id) REFERENCES ticket (id, empresa_id),
  CONSTRAINT cobro_de_cuota_cobrado_por_fkey FOREIGN KEY (cobrado_por) REFERENCES persona (id),
  CONSTRAINT cobro_de_cuota_anulado_por_fkey FOREIGN KEY (anulado_por) REFERENCES persona (id),
  CONSTRAINT cobro_de_cuota_anulacion_ck CHECK ((anulado_por IS NULL) = (anulado_en IS NULL))
);
CREATE UNIQUE INDEX cobro_de_cuota_vigente_uk ON cobro_de_cuota (empresa_id, cuota_id) WHERE anulado_en IS NULL;

-- El mes tiene que ser uno que el abono cobra. El abono se toma compartido: una baja a la vez espera, o esta espera a la baja y lee el último mes nuevo.
CREATE FUNCTION cuota_de_abono_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE v_abono public.abono;
BEGIN
  IF NEW.generada_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la cuota la genera la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'cuota_persona_del_contexto';
  END IF;
  IF NEW.version <> 1 OR NEW.motivo_de_ajuste IS NOT NULL THEN
    RAISE EXCEPTION 'una cuota nace sin ajuste' USING ERRCODE = '23514', CONSTRAINT = 'cuota_nace_sin_ajuste';
  END IF;
  SELECT * INTO v_abono FROM public.abono a WHERE a.id = NEW.abono_id AND a.empresa_id = NEW.empresa_id FOR SHARE;
  IF NOT FOUND THEN
    RETURN NEW; -- lo rechaza la clave foránea
  END IF;
  IF NEW.sucursal_id IS DISTINCT FROM v_abono.sucursal_id THEN
    RAISE EXCEPTION 'la cuota es de la sucursal del abono' USING ERRCODE = '23514', CONSTRAINT = 'cuota_sucursal_del_abono';
  END IF;
  IF NEW.mes < v_abono.desde_mes OR NEW.mes > coalesce(v_abono.hasta_mes, NEW.mes) THEN
    RAISE EXCEPTION 'el abono no cobra ese mes' USING ERRCODE = '23514', CONSTRAINT = 'cuota_fuera_del_abono';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION cuota_de_abono_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.abono_id IS DISTINCT FROM OLD.abono_id OR NEW.mes IS DISTINCT FROM OLD.mes OR NEW.moneda IS DISTINCT FROM OLD.moneda
     OR NEW.generada_por IS DISTINCT FROM OLD.generada_por OR NEW.generada_en IS DISTINCT FROM OLD.generada_en OR NEW.creada_en IS DISTINCT FROM OLD.creada_en THEN
    RAISE EXCEPTION 'de una cuota solo se ajusta el importe' USING ERRCODE = '23514', CONSTRAINT = 'cuota_inmutable';
  END IF;
  IF NEW.motivo_de_ajuste IS NULL THEN
    RAISE EXCEPTION 'el ajuste lleva motivo' USING ERRCODE = '23514', CONSTRAINT = 'cuota_ajuste_con_motivo';
  END IF;
  IF NEW.version <> OLD.version + 1 THEN
    RAISE EXCEPTION 'la versión de la cuota sube de a uno' USING ERRCODE = '23514', CONSTRAINT = 'cuota_version';
  END IF;
  IF EXISTS (SELECT 1 FROM public.cobro_de_cuota c WHERE c.empresa_id = OLD.empresa_id AND c.cuota_id = OLD.id AND c.anulado_en IS NULL) THEN
    RAISE EXCEPTION 'una cuota cobrada no se ajusta' USING ERRCODE = '23514', CONSTRAINT = 'cuota_ya_cobrada';
  END IF;
  RETURN NEW;
END
$$;

-- Toma abono → cuota → ticket. Con esas tres filas tomadas, lo que se comprueba vale hasta el fin de la transacción.
CREATE FUNCTION cobro_de_cuota_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_abono_id uuid;
  v_abono public.abono;
  v_cuota public.cuota_de_abono;
  v_ticket public.ticket;
BEGIN
  IF NEW.cobrado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la cuota la cobra la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'cuota_persona_del_contexto';
  END IF;
  IF NEW.anulado_en IS NOT NULL THEN
    RAISE EXCEPTION 'un cobro nace vigente' USING ERRCODE = '23514', CONSTRAINT = 'cobro_de_cuota_nace_vigente';
  END IF;
  SELECT q.abono_id INTO v_abono_id FROM public.cuota_de_abono q WHERE q.id = NEW.cuota_id AND q.empresa_id = NEW.empresa_id;
  IF NOT FOUND THEN
    RETURN NEW; -- lo rechaza la clave foránea
  END IF;
  SELECT * INTO v_abono FROM public.abono a WHERE a.id = v_abono_id AND a.empresa_id = NEW.empresa_id FOR SHARE;
  SELECT * INTO v_cuota FROM public.cuota_de_abono q WHERE q.id = NEW.cuota_id AND q.empresa_id = NEW.empresa_id FOR SHARE;
  IF v_cuota.mes > coalesce(v_abono.hasta_mes, v_cuota.mes) THEN
    RAISE EXCEPTION 'el abono no cobra ese mes' USING ERRCODE = '23514', CONSTRAINT = 'cuota_fuera_del_abono';
  END IF;
  SELECT * INTO v_ticket FROM public.ticket t WHERE t.id = NEW.ticket_id AND t.empresa_id = NEW.empresa_id FOR SHARE;
  IF NOT FOUND THEN
    RETURN NEW; -- lo rechaza la clave foránea
  END IF;
  IF v_ticket.estado <> 'COBRADO' OR v_ticket.total <> v_cuota.importe OR v_ticket.moneda <> v_cuota.moneda OR v_ticket.sucursal_id <> v_cuota.sucursal_id THEN
    RAISE EXCEPTION 'el ticket no es el cobro de esa cuota' USING ERRCODE = '23514', CONSTRAINT = 'cobro_de_cuota_ticket';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION cobro_de_cuota_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.cuota_id IS DISTINCT FROM OLD.cuota_id
     OR NEW.ticket_id IS DISTINCT FROM OLD.ticket_id OR NEW.cobrado_por IS DISTINCT FROM OLD.cobrado_por
     OR NEW.cobrado_en IS DISTINCT FROM OLD.cobrado_en OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'un cobro no cambia: se anula' USING ERRCODE = '23514', CONSTRAINT = 'cobro_de_cuota_inmutable';
  END IF;
  IF OLD.anulado_en IS NOT NULL THEN
    RAISE EXCEPTION 'un cobro se anula una sola vez' USING ERRCODE = '23514', CONSTRAINT = 'cobro_de_cuota_anulacion_unica';
  END IF;
  IF NEW.anulado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el cobro lo anula la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'cuota_persona_del_contexto';
  END IF;
  RETURN NEW;
END
$$;

-- Al COMMIT: un cobro solo se anula junto con su ticket (si no, la cuota se podría cobrar dos veces).
CREATE FUNCTION cobro_de_cuota_anulado_con_su_ticket() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.anulado_en IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.ticket t WHERE t.id = NEW.ticket_id AND t.empresa_id = NEW.empresa_id AND t.estado = 'ANULADO'
  ) THEN
    RAISE EXCEPTION 'el cobro de una cuota se anula con su ticket' USING ERRCODE = '23514', CONSTRAINT = 'cobro_de_cuota_sin_anular_el_ticket';
  END IF;
  RETURN NULL;
END
$$;

-- Al COMMIT: ningún camino deja un ticket anulado con su cuota todavía cobrada.
CREATE FUNCTION ticket_sin_cuota_cobrada_al_anular() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF EXISTS (SELECT 1 FROM public.cobro_de_cuota c WHERE c.empresa_id = NEW.empresa_id AND c.ticket_id = NEW.id AND c.anulado_en IS NULL) THEN
    RAISE EXCEPTION 'el ticket cobra una cuota: hay que anular también ese cobro' USING ERRCODE = '23514', CONSTRAINT = 'ticket_cuota_al_anular';
  END IF;
  RETURN NULL;
END
$$;

-- La baja no puede dejar afuera un mes ya cobrado. La fila del abono ya está tomada por el UPDATE: un cobro a la vez espera o ya terminó y se ve.
CREATE FUNCTION abono_sin_mes_cobrado_afuera() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.cuota_de_abono q
      JOIN public.cobro_de_cuota c ON c.cuota_id = q.id AND c.empresa_id = q.empresa_id AND c.anulado_en IS NULL
     WHERE q.empresa_id = NEW.empresa_id AND q.abono_id = NEW.id AND q.mes > NEW.hasta_mes
  ) THEN
    RAISE EXCEPTION 'hay un mes posterior ya cobrado' USING ERRCODE = '23514', CONSTRAINT = 'abono_mes_ya_cobrado';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER cuota_de_abono_alta BEFORE INSERT ON cuota_de_abono FOR EACH ROW EXECUTE FUNCTION cuota_de_abono_validar_alta();
CREATE TRIGGER cuota_de_abono_cambio BEFORE UPDATE ON cuota_de_abono FOR EACH ROW EXECUTE FUNCTION cuota_de_abono_validar_cambio();
CREATE TRIGGER cuota_de_abono_sin_borrado BEFORE DELETE ON cuota_de_abono FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER cuota_de_abono_sin_truncate BEFORE TRUNCATE ON cuota_de_abono FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER cobro_de_cuota_alta BEFORE INSERT ON cobro_de_cuota FOR EACH ROW EXECUTE FUNCTION cobro_de_cuota_validar_alta();
CREATE TRIGGER cobro_de_cuota_cambio BEFORE UPDATE ON cobro_de_cuota FOR EACH ROW EXECUTE FUNCTION cobro_de_cuota_validar_cambio();
CREATE CONSTRAINT TRIGGER cobro_de_cuota_con_su_ticket AFTER UPDATE ON cobro_de_cuota DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION cobro_de_cuota_anulado_con_su_ticket();
CREATE TRIGGER cobro_de_cuota_sin_borrado BEFORE DELETE ON cobro_de_cuota FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER cobro_de_cuota_sin_truncate BEFORE TRUNCATE ON cobro_de_cuota FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE CONSTRAINT TRIGGER ticket_cuota_al_anular AFTER UPDATE OF estado ON ticket DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.estado = 'ANULADO' AND OLD.estado <> 'ANULADO') EXECUTE FUNCTION ticket_sin_cuota_cobrada_al_anular();
CREATE TRIGGER abono_meses_cobrados BEFORE UPDATE OF hasta_mes ON abono FOR EACH ROW EXECUTE FUNCTION abono_sin_mes_cobrado_afuera();

REVOKE ALL ON cuota_de_abono, cobro_de_cuota FROM PUBLIC;
GRANT SELECT ON cuota_de_abono, cobro_de_cuota TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, abono_id, mes, importe, generada_por, generada_en) ON cuota_de_abono TO pedernal_app;
GRANT UPDATE (importe, motivo_de_ajuste, version) ON cuota_de_abono TO pedernal_app;
GRANT INSERT (id, empresa_id, cuota_id, ticket_id, cobrado_por, cobrado_en) ON cobro_de_cuota TO pedernal_app;
GRANT UPDATE (anulado_por, anulado_en) ON cobro_de_cuota TO pedernal_app;

ALTER TABLE cuota_de_abono ENABLE ROW LEVEL SECURITY;
ALTER TABLE cuota_de_abono FORCE ROW LEVEL SECURITY;
ALTER TABLE cobro_de_cuota ENABLE ROW LEVEL SECURITY;
ALTER TABLE cobro_de_cuota FORCE ROW LEVEL SECURITY;
CREATE POLICY cuota_de_abono_app_leer ON cuota_de_abono FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY cuota_de_abono_app_alta ON cuota_de_abono FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY cuota_de_abono_app_cambiar ON cuota_de_abono FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY cobro_de_cuota_app_leer ON cobro_de_cuota FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY cobro_de_cuota_app_alta ON cobro_de_cuota FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY cobro_de_cuota_app_cambiar ON cobro_de_cuota FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
