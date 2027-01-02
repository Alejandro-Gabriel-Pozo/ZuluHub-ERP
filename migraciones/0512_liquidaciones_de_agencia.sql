-- 0512_liquidaciones_de_agencia: la LIQUIDACIÓN de comisiones (DEC-RES-221). Solo registra: no mueve caja ni cuenta corriente.
--  * Solo habitaciones FINALIZADAS con agencia vigente. Base = precio pactado vigente (IVA incluido, sin consumos). Comisión por renglón con restos mayores.
--  * Una habitación no se liquida dos veces (índice único sobre los renglones vigentes). `id` lo manda la app y `huella` distingue un reintento de otro pedido.
--  * No se borra: se anula (una vez) y sus renglones dejan de estar vigentes en la misma transacción.
--  * Orden de bloqueos: estadías (por id) → asignaciones → liquidación.
--  * Reversión: `migraciones/reversiones/0512_revertir_liquidaciones_de_agencia.sql`. FRENA (55000) si hay alguna liquidación.
DO $$
BEGIN
  IF to_regclass('public.agencia_en_reserva') IS NULL OR to_regclass('public.renglon_pactado') IS NULL THEN
    RAISE EXCEPTION '0512 necesita 0213 y 0511 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.liquidacion_de_agencia') IS NOT NULL THEN
    RAISE EXCEPTION 'las tablas de liquidación ya existen: hay que revisarlas antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE liquidacion_de_agencia (
  id                  uuid NOT NULL DEFAULT uuidv7(),
  empresa_id          uuid NOT NULL,
  sucursal_id         uuid NOT NULL,
  agencia_id          uuid NOT NULL,
  moneda              char(3) NOT NULL DEFAULT 'ARS',
  importe_calculado   numeric(18,2) NOT NULL,
  importe             numeric(18,2) NOT NULL,
  motivo_de_ajuste    text,
  huella              text NOT NULL,
  liquidada_por       uuid NOT NULL,
  liquidada_en        timestamptz NOT NULL,
  anulada_por         uuid,
  anulada_en          timestamptz,
  motivo_de_anulacion text,
  creado_en           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT liquidacion_de_agencia_pkey PRIMARY KEY (id),
  CONSTRAINT liquidacion_de_agencia_id_empresa_sucursal_uk UNIQUE (id, empresa_id, sucursal_id),
  CONSTRAINT liquidacion_de_agencia_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT liquidacion_de_agencia_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES sucursal (id, empresa_id),
  CONSTRAINT liquidacion_de_agencia_agencia_fkey FOREIGN KEY (agencia_id, empresa_id) REFERENCES agencia (id, empresa_id),
  CONSTRAINT liquidacion_de_agencia_liquidada_por_fkey FOREIGN KEY (liquidada_por) REFERENCES persona (id),
  CONSTRAINT liquidacion_de_agencia_anulada_por_fkey FOREIGN KEY (anulada_por) REFERENCES persona (id),
  CONSTRAINT liquidacion_de_agencia_moneda_ck CHECK (moneda = 'ARS'),
  CONSTRAINT liquidacion_de_agencia_importes_ck CHECK (importe_calculado >= 0 AND importe >= 0),
  CONSTRAINT liquidacion_de_agencia_ajuste_ck CHECK (importe = importe_calculado OR motivo_de_ajuste IS NOT NULL),
  CONSTRAINT liquidacion_de_agencia_motivo_ck CHECK (motivo_de_ajuste IS NULL OR texto_de_catalogo_valido(motivo_de_ajuste, 200)),
  CONSTRAINT liquidacion_de_agencia_huella_ck CHECK (huella ~ '^[0-9a-f]{64}$'),
  CONSTRAINT liquidacion_de_agencia_anulacion_ck CHECK ((anulada_por IS NULL) = (anulada_en IS NULL) AND (anulada_por IS NULL) = (motivo_de_anulacion IS NULL)
    AND (motivo_de_anulacion IS NULL OR texto_de_catalogo_valido(motivo_de_anulacion, 200)))
);
CREATE INDEX liquidacion_de_agencia_idx ON liquidacion_de_agencia (empresa_id, sucursal_id, agencia_id, liquidada_en);

CREATE TABLE renglon_de_liquidacion_de_agencia (
  id                 uuid NOT NULL DEFAULT uuidv7(),
  empresa_id         uuid NOT NULL,
  sucursal_id        uuid NOT NULL,
  liquidacion_id     uuid NOT NULL,
  asignacion_id      uuid NOT NULL,
  estadia_id         uuid NOT NULL,
  base               numeric(18,2) NOT NULL,
  porcentaje         numeric(5,2) NOT NULL,
  comision_calculada numeric(18,2) NOT NULL,
  vigente            boolean NOT NULL DEFAULT true,
  creado_en          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT renglon_de_liquidacion_de_agencia_pkey PRIMARY KEY (id),
  CONSTRAINT renglon_liq_agencia_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT renglon_liq_agencia_liquidacion_fkey FOREIGN KEY (liquidacion_id, empresa_id, sucursal_id) REFERENCES liquidacion_de_agencia (id, empresa_id, sucursal_id),
  CONSTRAINT renglon_liq_agencia_asignacion_fkey FOREIGN KEY (asignacion_id, empresa_id) REFERENCES agencia_en_reserva (id, empresa_id),
  CONSTRAINT renglon_liq_agencia_estadia_fkey FOREIGN KEY (estadia_id, empresa_id, sucursal_id) REFERENCES estadia (id, empresa_id, sucursal_id),
  CONSTRAINT renglon_liq_agencia_importes_ck CHECK (base >= 0 AND comision_calculada >= 0 AND porcentaje BETWEEN 0 AND 100)
);
CREATE UNIQUE INDEX renglon_liq_agencia_una_vez_uk ON renglon_de_liquidacion_de_agencia (empresa_id, estadia_id) WHERE vigente;
CREATE INDEX renglon_liq_agencia_por_liquidacion_idx ON renglon_de_liquidacion_de_agencia (empresa_id, liquidacion_id);
CREATE INDEX renglon_liq_agencia_por_asignacion_idx ON renglon_de_liquidacion_de_agencia (empresa_id, asignacion_id) WHERE vigente;

CREATE FUNCTION liquidacion_de_agencia_validar() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.liquidada_por IS DISTINCT FROM public.app_persona_id() THEN
      RAISE EXCEPTION 'liquida la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'agencia_persona_del_contexto';
    END IF;
    IF NEW.anulada_en IS NOT NULL THEN
      RAISE EXCEPTION 'una liquidación nace vigente' USING ERRCODE = '23514', CONSTRAINT = 'liquidacion_de_agencia_nace_vigente';
    END IF;
  ELSE
    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
       OR NEW.agencia_id IS DISTINCT FROM OLD.agencia_id OR NEW.moneda IS DISTINCT FROM OLD.moneda OR NEW.importe IS DISTINCT FROM OLD.importe
       OR NEW.importe_calculado IS DISTINCT FROM OLD.importe_calculado OR NEW.motivo_de_ajuste IS DISTINCT FROM OLD.motivo_de_ajuste
       OR NEW.huella IS DISTINCT FROM OLD.huella OR NEW.liquidada_por IS DISTINCT FROM OLD.liquidada_por
       OR NEW.liquidada_en IS DISTINCT FROM OLD.liquidada_en OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
      RAISE EXCEPTION 'una liquidación no cambia: se anula' USING ERRCODE = '23514', CONSTRAINT = 'liquidacion_de_agencia_inmutable';
    END IF;
    IF OLD.anulada_en IS NOT NULL THEN
      RAISE EXCEPTION 'se anula una sola vez' USING ERRCODE = '23514', CONSTRAINT = 'liquidacion_de_agencia_anulada_una_vez';
    END IF;
    IF NEW.anulada_por IS DISTINCT FROM public.app_persona_id() THEN
      RAISE EXCEPTION 'anula la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'agencia_persona_del_contexto';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION renglon_liq_agencia_validar() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_estado text;
  v_asignacion public.agencia_en_reserva%ROWTYPE;
  v_liquidacion public.liquidacion_de_agencia%ROWTYPE;
  v_base numeric(18,2);
  v_suelto numeric(18,2);
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
       OR NEW.liquidacion_id IS DISTINCT FROM OLD.liquidacion_id OR NEW.asignacion_id IS DISTINCT FROM OLD.asignacion_id
       OR NEW.estadia_id IS DISTINCT FROM OLD.estadia_id OR NEW.base IS DISTINCT FROM OLD.base OR NEW.porcentaje IS DISTINCT FROM OLD.porcentaje
       OR NEW.comision_calculada IS DISTINCT FROM OLD.comision_calculada OR NEW.creado_en IS DISTINCT FROM OLD.creado_en
       OR NOT OLD.vigente OR NEW.vigente THEN
      RAISE EXCEPTION 'un renglón solo deja de estar vigente' USING ERRCODE = '23514', CONSTRAINT = 'renglon_liq_agencia_inmutable';
    END IF;
    RETURN NEW;
  END IF;
  IF NOT NEW.vigente THEN
    RAISE EXCEPTION 'un renglón nace vigente' USING ERRCODE = '23514', CONSTRAINT = 'renglon_liq_agencia_nace_vigente';
  END IF;
  SELECT e.estado, e.importe_pactado INTO v_estado, v_suelto FROM public.estadia e WHERE e.id = NEW.estadia_id AND e.empresa_id = NEW.empresa_id FOR SHARE;
  IF v_estado IS DISTINCT FROM 'FINALIZADA' THEN
    RAISE EXCEPTION 'la comisión se liquida después de la salida' USING ERRCODE = '23514', CONSTRAINT = 'renglon_liq_agencia_estadia_finalizada';
  END IF;
  SELECT * INTO v_asignacion FROM public.agencia_en_reserva a WHERE a.id = NEW.asignacion_id AND a.empresa_id = NEW.empresa_id FOR SHARE;
  SELECT * INTO v_liquidacion FROM public.liquidacion_de_agencia l WHERE l.id = NEW.liquidacion_id AND l.empresa_id = NEW.empresa_id;
  IF v_asignacion.quitada_en IS NOT NULL OR v_asignacion.estadia_id IS DISTINCT FROM NEW.estadia_id
     OR v_asignacion.agencia_id IS DISTINCT FROM v_liquidacion.agencia_id OR v_asignacion.porcentaje <> NEW.porcentaje
     OR v_liquidacion.anulada_en IS NOT NULL THEN
    RAISE EXCEPTION 'el renglón es de la asignación vigente de esa agencia' USING ERRCODE = '23514', CONSTRAINT = 'renglon_liq_agencia_de_su_asignacion';
  END IF;
  SELECT COALESCE(sum(r.importe), v_suelto, 0) INTO v_base FROM public.renglon_pactado r
   WHERE r.empresa_id = NEW.empresa_id AND r.estadia_id = NEW.estadia_id AND r.estado = 'VIGENTE';
  IF NEW.base <> v_base THEN
    RAISE EXCEPTION 'la base es el precio pactado de la habitación (por noche o, sin noches, el importe suelto)' USING ERRCODE = '23514', CONSTRAINT = 'renglon_liq_agencia_base';
  END IF;
  IF abs(NEW.comision_calculada - (NEW.base * NEW.porcentaje / 100)) >= 0.02 THEN
    RAISE EXCEPTION 'la comisión no sale de la base y el porcentaje' USING ERRCODE = '23514', CONSTRAINT = 'renglon_liq_agencia_comision';
  END IF;
  RETURN NEW;
END
$$;

-- Al COMMIT: los renglones suman lo calculado (redondeado una sola vez), hay al menos uno y están vigentes si y solo si la liquidación no está anulada.
CREATE FUNCTION liquidacion_de_agencia_cuadra() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_id uuid;
  v_liquidacion public.liquidacion_de_agencia%ROWTYPE;
  v_cuantos integer;
  v_suma numeric;
  v_exacto numeric;
  v_vigentes integer;
BEGIN
  IF TG_TABLE_NAME = 'liquidacion_de_agencia' THEN v_id := NEW.id; ELSE v_id := NEW.liquidacion_id; END IF;
  SELECT * INTO v_liquidacion FROM public.liquidacion_de_agencia l WHERE l.id = v_id AND l.empresa_id = NEW.empresa_id;
  SELECT count(*), COALESCE(sum(r.comision_calculada), 0), COALESCE(sum(r.base * r.porcentaje / 100), 0), count(*) FILTER (WHERE r.vigente)
    INTO v_cuantos, v_suma, v_exacto, v_vigentes
    FROM public.renglon_de_liquidacion_de_agencia r WHERE r.liquidacion_id = v_id AND r.empresa_id = NEW.empresa_id;
  IF v_cuantos = 0 OR v_suma <> v_liquidacion.importe_calculado OR v_liquidacion.importe_calculado <> round(v_exacto, 2)
     OR v_vigentes <> (CASE WHEN v_liquidacion.anulada_en IS NULL THEN v_cuantos ELSE 0 END) THEN
    RAISE EXCEPTION 'la liquidación no cuadra con sus renglones' USING ERRCODE = '23514', CONSTRAINT = 'liquidacion_de_agencia_cuadra';
  END IF;
  RETURN NULL;
END
$$;

-- No se quita la agencia de una habitación ya liquidada. Toma primero la fila de la asignación (la tiene el UPDATE): un renglón a la vez la toma FOR SHARE.
CREATE FUNCTION agencia_en_reserva_sin_liquidar() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF EXISTS (SELECT 1 FROM public.renglon_de_liquidacion_de_agencia r WHERE r.empresa_id = NEW.empresa_id AND r.asignacion_id = NEW.id AND r.vigente) THEN
    RAISE EXCEPTION 'esa habitación ya se liquidó: primero hay que anular la liquidación' USING ERRCODE = '23514', CONSTRAINT = 'agencia_en_reserva_liquidada';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER liquidacion_de_agencia_validar BEFORE INSERT OR UPDATE ON liquidacion_de_agencia FOR EACH ROW EXECUTE FUNCTION liquidacion_de_agencia_validar();
CREATE TRIGGER renglon_liq_agencia_validar BEFORE INSERT OR UPDATE ON renglon_de_liquidacion_de_agencia FOR EACH ROW EXECUTE FUNCTION renglon_liq_agencia_validar();
CREATE TRIGGER agencia_en_reserva_sin_liquidar BEFORE UPDATE ON agencia_en_reserva FOR EACH ROW EXECUTE FUNCTION agencia_en_reserva_sin_liquidar();
CREATE CONSTRAINT TRIGGER liquidacion_de_agencia_cuadra AFTER INSERT OR UPDATE ON liquidacion_de_agencia
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION liquidacion_de_agencia_cuadra();
CREATE CONSTRAINT TRIGGER renglon_liq_agencia_cuadra AFTER INSERT OR UPDATE ON renglon_de_liquidacion_de_agencia
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION liquidacion_de_agencia_cuadra();
CREATE TRIGGER liquidacion_de_agencia_sin_borrado BEFORE DELETE ON liquidacion_de_agencia FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER liquidacion_de_agencia_sin_truncate BEFORE TRUNCATE ON liquidacion_de_agencia FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER renglon_liq_agencia_sin_borrado BEFORE DELETE ON renglon_de_liquidacion_de_agencia FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER renglon_liq_agencia_sin_truncate BEFORE TRUNCATE ON renglon_de_liquidacion_de_agencia FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

REVOKE ALL ON liquidacion_de_agencia, renglon_de_liquidacion_de_agencia FROM PUBLIC;
GRANT SELECT ON liquidacion_de_agencia, renglon_de_liquidacion_de_agencia TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, agencia_id, importe_calculado, importe, motivo_de_ajuste, huella, liquidada_por, liquidada_en) ON liquidacion_de_agencia TO pedernal_app;
GRANT UPDATE (anulada_por, anulada_en, motivo_de_anulacion) ON liquidacion_de_agencia TO pedernal_app;
GRANT INSERT (empresa_id, sucursal_id, liquidacion_id, asignacion_id, estadia_id, base, porcentaje, comision_calculada) ON renglon_de_liquidacion_de_agencia TO pedernal_app;
GRANT UPDATE (vigente) ON renglon_de_liquidacion_de_agencia TO pedernal_app;

ALTER TABLE liquidacion_de_agencia ENABLE ROW LEVEL SECURITY;
ALTER TABLE liquidacion_de_agencia FORCE ROW LEVEL SECURITY;
ALTER TABLE renglon_de_liquidacion_de_agencia ENABLE ROW LEVEL SECURITY;
ALTER TABLE renglon_de_liquidacion_de_agencia FORCE ROW LEVEL SECURITY;
CREATE POLICY liquidacion_de_agencia_app_leer ON liquidacion_de_agencia FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY liquidacion_de_agencia_app_alta ON liquidacion_de_agencia FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY liquidacion_de_agencia_app_cambiar ON liquidacion_de_agencia FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY renglon_liq_agencia_app_leer ON renglon_de_liquidacion_de_agencia FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY renglon_liq_agencia_app_alta ON renglon_de_liquidacion_de_agencia FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY renglon_liq_agencia_app_cambiar ON renglon_de_liquidacion_de_agencia FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
