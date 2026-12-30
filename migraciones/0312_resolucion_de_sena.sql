-- 0312_resolucion_de_sena: qué se hizo con la seña de una estadía cancelada o no presentada, además de devolverla: RETENER (penalidad) o DEJAR A FAVOR (DEC-RES-130, 135, 139).
-- ADITIVA sobre las filas: siembra una clase del libro, dos tablas nuevas y sus disparadores. REEMPLAZA la función del tope (0259/0288/0310) para que lo retenido deje de contar.
--
--  * El cobro NO se toca. Solo alta: cada resolución es una fila, con quién, cuándo, cuánto se había propuesto y el motivo si se apartó. Anularla es otra fila.
--  * RETENCION: un cargo `PENALIDAD_DE_RESERVA` en la cuenta del cliente, imputado contra la seña, por el mismo importe y en la MISMA transacción: no suma deuda. El tope (la seña libre) lo impone el libro.
--  * A_FAVOR: la plata ya está a favor del cliente en su cuenta; no mueve nada, solo deja dicho que no queda pendiente.
--  * Retenido + a favor nunca pasa la seña: lo frenan el alta (en los dos órdenes) y la devolución (no se devuelve lo que se dejó a favor: antes se anula esa resolución).
--  * Una vigente por cobro y tipo. La estadía se toma: dos personas a la vez, o retener mientras se devuelve o se factura, se turnan.
--  * RLS activa y FORZADA; nadie recibe UPDATE, DELETE ni TRUNCATE. Claves foráneas compuestas con la empresa. `id` lo manda la app (idempotencia).
--  * Reversión: `migraciones/reversiones/0312_revertir_resolucion_de_sena.sql`. FRENA (55000) si hay resoluciones.

DO $$
BEGIN
  IF to_regclass('public.devolucion_de_cobro_de_reserva') IS NULL OR to_regclass('public.saldo_de_imputacion') IS NULL OR to_regclass('public.clase_de_asiento') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('public.cobro_de_reserva') AND attname = 'tipo' AND NOT attisdropped) THEN
    RAISE EXCEPTION '0312 requiere 0092, 0310 y 0311 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.resolucion_de_sena') IS NOT NULL THEN
    RAISE EXCEPTION 'la tabla de 0312 ya existe: hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE clase_de_asiento NO FORCE ROW LEVEL SECURITY;
INSERT INTO clase_de_asiento (sentido, clase, signo, exige_detalle, admite_vencimiento) VALUES
  ('A_COBRAR', 'PENALIDAD_DE_RESERVA', '+', false, false)
ON CONFLICT (sentido, clase) DO NOTHING;
ALTER TABLE clase_de_asiento FORCE ROW LEVEL SECURITY;

CREATE TABLE resolucion_de_sena (
  id            uuid NOT NULL DEFAULT uuidv7(),
  empresa_id    uuid NOT NULL,
  sucursal_id   uuid NOT NULL,
  estadia_id    uuid NOT NULL,
  cobro_id      uuid NOT NULL,
  tipo          text NOT NULL,
  importe       numeric(18,2) NOT NULL,
  moneda        char(3) NOT NULL DEFAULT 'ARS',
  propuesto     numeric(18,2) NOT NULL,   -- lo que daba la política: para ver cuándo alguien se apartó
  motivo        text,
  asiento_id    uuid,                     -- el cargo PENALIDAD_DE_RESERVA; solo en RETENCION
  huella        text NOT NULL,
  resuelto_por  uuid NOT NULL,
  resuelto_en   timestamptz NOT NULL,
  creado_en     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT resolucion_de_sena_pkey PRIMARY KEY (id),
  CONSTRAINT resolucion_de_sena_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT resolucion_de_sena_asiento_uk UNIQUE (empresa_id, asiento_id),
  CONSTRAINT resolucion_de_sena_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT resolucion_de_sena_cobro_fkey FOREIGN KEY (cobro_id, empresa_id, sucursal_id, estadia_id) REFERENCES cobro_de_reserva (id, empresa_id, sucursal_id, estadia_id),
  CONSTRAINT resolucion_de_sena_asiento_fkey FOREIGN KEY (empresa_id, asiento_id) REFERENCES asiento_de_saldo (empresa_id, id),
  CONSTRAINT resolucion_de_sena_resuelto_por_fkey FOREIGN KEY (resuelto_por) REFERENCES persona (id),
  CONSTRAINT resolucion_de_sena_tipo_ck CHECK (tipo IN ('RETENCION', 'A_FAVOR')),
  CONSTRAINT resolucion_de_sena_moneda_ck CHECK (moneda = 'ARS'),
  CONSTRAINT resolucion_de_sena_importe_ck CHECK (importe > 0 AND importe < 1000000000),
  CONSTRAINT resolucion_de_sena_propuesto_ck CHECK (propuesto >= 0 AND propuesto < 1000000000),
  CONSTRAINT resolucion_de_sena_forma_ck CHECK ((tipo = 'RETENCION') = (asiento_id IS NOT NULL)),
  CONSTRAINT resolucion_de_sena_motivo_ck CHECK (motivo IS NULL OR (motivo = btrim(motivo) AND char_length(motivo) BETWEEN 1 AND 500)),
  CONSTRAINT resolucion_de_sena_apartada_ck CHECK (tipo <> 'RETENCION' OR importe = propuesto OR motivo IS NOT NULL),
  CONSTRAINT resolucion_de_sena_huella_ck CHECK (huella ~ '^[0-9a-f]{64}$')
);
CREATE INDEX resolucion_de_sena_estadia_ix ON resolucion_de_sena (empresa_id, estadia_id);

CREATE TABLE anulacion_de_resolucion_de_sena (
  id              uuid NOT NULL DEFAULT uuidv7(),
  empresa_id      uuid NOT NULL,
  resolucion_id   uuid NOT NULL,
  asiento_id      uuid,                   -- la anulación del cargo en el libro; solo si la resolución era RETENCION
  motivo          text NOT NULL,
  anulado_por     uuid NOT NULL,
  anulado_en      timestamptz NOT NULL,
  creado_en       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT anulacion_de_resolucion_de_sena_pkey PRIMARY KEY (id),
  CONSTRAINT anulacion_de_resolucion_de_sena_una_uk UNIQUE (empresa_id, resolucion_id),
  CONSTRAINT anulacion_de_resolucion_de_sena_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT anulacion_de_resolucion_de_sena_resolucion_fkey FOREIGN KEY (resolucion_id, empresa_id) REFERENCES resolucion_de_sena (id, empresa_id),
  CONSTRAINT anulacion_de_resolucion_de_sena_asiento_fkey FOREIGN KEY (empresa_id, asiento_id) REFERENCES asiento_de_saldo (empresa_id, id),
  CONSTRAINT anulacion_de_resolucion_de_sena_anulado_por_fkey FOREIGN KEY (anulado_por) REFERENCES persona (id),
  CONSTRAINT anulacion_de_resolucion_de_sena_motivo_ck CHECK (motivo = btrim(motivo) AND char_length(motivo) BETWEEN 1 AND 500)
);

-- Lo dejado a favor y vigente de un cobro. Con los permisos de quien llama (RLS por empresa).
CREATE FUNCTION sena_dejada_a_favor(p_empresa uuid, p_cobro uuid) RETURNS numeric LANGUAGE sql STABLE
  SET search_path = pg_catalog, public, pg_temp AS
$$
  SELECT COALESCE(sum(r.importe), 0) FROM public.resolucion_de_sena r
   WHERE r.empresa_id = p_empresa AND r.cobro_id = p_cobro AND r.tipo = 'A_FAVOR'
     AND NOT EXISTS (SELECT 1 FROM public.anulacion_de_resolucion_de_sena x WHERE x.empresa_id = r.empresa_id AND x.resolucion_id = r.id)
$$;

CREATE FUNCTION resolucion_de_sena_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_cobro public.cobro_de_reserva%ROWTYPE;
  v_estado text;
  v_libre numeric;
BEGIN
  IF current_setting('transaction_isolation') <> 'serializable' THEN
    RAISE EXCEPTION 'resolver una seña exige una transacción serializable' USING ERRCODE = '25000', CONSTRAINT = 'resolucion_de_sena_aislamiento';
  END IF;
  IF NEW.resuelto_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la resolución la hace la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'resolucion_de_sena_persona_del_contexto';
  END IF;
  SELECT e.estado INTO v_estado FROM public.estadia e WHERE e.id = NEW.estadia_id AND e.empresa_id = NEW.empresa_id FOR UPDATE;
  IF v_estado IS NULL OR v_estado NOT IN ('CANCELADA', 'NO_SHOW') THEN
    RAISE EXCEPTION 'solo se resuelve la seña de una cancelada o no presentada' USING ERRCODE = '23514', CONSTRAINT = 'resolucion_de_sena_estado';
  END IF;
  SELECT * INTO v_cobro FROM public.cobro_de_reserva c WHERE c.id = NEW.cobro_id AND c.empresa_id = NEW.empresa_id;
  IF v_cobro.tipo IS DISTINCT FROM 'SENA' OR EXISTS (SELECT 1 FROM public.anulacion_de_cobro_de_reserva a WHERE a.empresa_id = NEW.empresa_id AND a.cobro_id = NEW.cobro_id) THEN
    RAISE EXCEPTION 'solo se resuelve una seña que sigue cobrada' USING ERRCODE = '23514', CONSTRAINT = 'resolucion_de_sena_cobro';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.resolucion_de_sena r
     WHERE r.empresa_id = NEW.empresa_id AND r.cobro_id = NEW.cobro_id AND r.tipo = NEW.tipo
       AND NOT EXISTS (SELECT 1 FROM public.anulacion_de_resolucion_de_sena x WHERE x.empresa_id = r.empresa_id AND x.resolucion_id = r.id)
  ) THEN
    RAISE EXCEPTION 'esa seña ya tiene una resolución de ese tipo' USING ERRCODE = '23505', CONSTRAINT = 'resolucion_de_sena_una_vigente';
  END IF;
  IF NEW.tipo = 'RETENCION' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.asiento_de_saldo a
        JOIN public.saldo_de_imputacion i ON i.empresa_id = a.empresa_id AND i.saldado_id = a.id AND i.saldante_id = v_cobro.asiento_id
       WHERE a.empresa_id = NEW.empresa_id AND a.id = NEW.asiento_id AND a.clase = 'PENALIDAD_DE_RESERVA' AND a.anula_a IS NULL
         AND a.origen_tipo = 'reservas.retencion_de_sena' AND a.origen_id = NEW.id AND a.parte_id = v_cobro.cliente_parte_id
         AND a.importe = NEW.importe AND i.importe = NEW.importe
    ) THEN
      RAISE EXCEPTION 'lo retenido queda en la cuenta del cliente, imputado a su seña' USING ERRCODE = '23514', CONSTRAINT = 'resolucion_de_sena_libro';
    END IF;
    -- Ya imputada la retención, lo dejado a favor tiene que seguir cabiendo en lo que queda libre.
    IF public.sena_dejada_a_favor(NEW.empresa_id, NEW.cobro_id) > (
      SELECT s.tope - s.importe_imputado FROM public.saldo_de_asiento s WHERE s.empresa_id = NEW.empresa_id AND s.asiento_id = v_cobro.asiento_id
    ) THEN
      RAISE EXCEPTION 'retenido y a favor no pasan la seña' USING ERRCODE = '23514', CONSTRAINT = 'resolucion_de_sena_tope';
    END IF;
  ELSE
    SELECT s.tope - s.importe_imputado INTO v_libre FROM public.saldo_de_asiento s WHERE s.empresa_id = NEW.empresa_id AND s.asiento_id = v_cobro.asiento_id;
    IF v_libre IS NULL OR NEW.importe > v_libre THEN
      RAISE EXCEPTION 'no se deja a favor más de lo que queda de la seña' USING ERRCODE = '23514', CONSTRAINT = 'resolucion_de_sena_tope';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION anulacion_de_resolucion_de_sena_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_res public.resolucion_de_sena%ROWTYPE;
BEGIN
  IF current_setting('transaction_isolation') <> 'serializable' THEN
    RAISE EXCEPTION 'anular una resolución exige una transacción serializable' USING ERRCODE = '25000', CONSTRAINT = 'anulacion_de_resolucion_de_sena_aislamiento';
  END IF;
  IF NEW.anulado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la anulación la hace la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'anulacion_de_resolucion_de_sena_persona';
  END IF;
  SELECT * INTO v_res FROM public.resolucion_de_sena r WHERE r.id = NEW.resolucion_id AND r.empresa_id = NEW.empresa_id;
  PERFORM 1 FROM public.estadia e WHERE e.id = v_res.estadia_id AND e.empresa_id = NEW.empresa_id FOR UPDATE;
  IF (v_res.tipo = 'RETENCION') IS DISTINCT FROM (NEW.asiento_id IS NOT NULL) OR (v_res.tipo = 'RETENCION' AND NOT EXISTS (
    SELECT 1 FROM public.asiento_de_saldo a WHERE a.empresa_id = NEW.empresa_id AND a.id = NEW.asiento_id AND a.anula_a = v_res.asiento_id
  )) THEN
    RAISE EXCEPTION 'anular una retención anula su cargo en la cuenta' USING ERRCODE = '23514', CONSTRAINT = 'anulacion_de_resolucion_de_sena_libro';
  END IF;
  RETURN NEW;
END
$$;

-- Con una retención vigente la seña no se anula: la anulación saca el cobro entero y la retención quedaría sin seña.
CREATE FUNCTION anulacion_de_sena_resuelta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  PERFORM 1 FROM public.estadia e WHERE e.id = NEW.estadia_id AND e.empresa_id = NEW.empresa_id FOR UPDATE;
  IF EXISTS (
    SELECT 1 FROM public.resolucion_de_sena r
     WHERE r.empresa_id = NEW.empresa_id AND r.cobro_id = NEW.cobro_id
       AND NOT EXISTS (SELECT 1 FROM public.anulacion_de_resolucion_de_sena x WHERE x.empresa_id = r.empresa_id AND x.resolucion_id = r.id)
  ) THEN
    RAISE EXCEPTION 'no se anula una seña resuelta' USING ERRCODE = '23514', CONSTRAINT = 'anulacion_de_cobro_de_reserva_resuelta';
  END IF;
  RETURN NEW;
END
$$;

-- No se devuelve lo que se dejó a favor: al anotar la devolución (ya imputada en la cuenta) lo dejado a favor tiene que seguir cabiendo en lo libre.
CREATE FUNCTION devolucion_de_sena_a_favor() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  PERFORM 1 FROM public.estadia e WHERE e.id = NEW.estadia_id AND e.empresa_id = NEW.empresa_id FOR UPDATE;
  IF public.sena_dejada_a_favor(NEW.empresa_id, NEW.cobro_id) > (
    SELECT s.tope - s.importe_imputado FROM public.cobro_de_reserva c
      JOIN public.saldo_de_asiento s ON s.empresa_id = c.empresa_id AND s.asiento_id = c.asiento_id
     WHERE c.empresa_id = NEW.empresa_id AND c.id = NEW.cobro_id
  ) THEN
    RAISE EXCEPTION 'esa plata se dejó a favor del cliente: antes se anula esa resolución' USING ERRCODE = '23514', CONSTRAINT = 'devolucion_de_cobro_de_reserva_a_favor';
  END IF;
  RETURN NEW;
END
$$;

-- El tope de 0310, sin lo retenido.
CREATE OR REPLACE FUNCTION cobro_de_reserva_verificar_tope() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_cobrado numeric;
  v_debe numeric;
BEGIN
  SELECT COALESCE(sum(m.importe), 0) INTO v_cobrado
    FROM public.cobro_de_reserva c JOIN public.movimiento_de_dinero m ON m.empresa_id = c.empresa_id AND m.id = c.ingreso_id
   WHERE c.empresa_id = NEW.empresa_id AND c.estadia_id = NEW.estadia_id
     AND NOT EXISTS (SELECT 1 FROM public.anulacion_de_cobro_de_reserva a WHERE a.empresa_id = c.empresa_id AND a.cobro_id = c.id);
  SELECT v_cobrado - COALESCE(sum(m.importe), 0) INTO v_cobrado
    FROM public.devolucion_de_cobro_de_reserva d JOIN public.movimiento_de_dinero m ON m.empresa_id = d.empresa_id AND m.id = d.movimiento_de_dinero_id
   WHERE d.empresa_id = NEW.empresa_id AND d.estadia_id = NEW.estadia_id;
  SELECT v_cobrado - COALESCE(sum(r.importe), 0) INTO v_cobrado
    FROM public.resolucion_de_sena r
   WHERE r.empresa_id = NEW.empresa_id AND r.estadia_id = NEW.estadia_id AND r.tipo = 'RETENCION'
     AND NOT EXISTS (SELECT 1 FROM public.anulacion_de_resolucion_de_sena x WHERE x.empresa_id = r.empresa_id AND x.resolucion_id = r.id);
  SELECT COALESCE((SELECT sum(f.importe) FROM public.cargo_de_folio f WHERE f.empresa_id = NEW.empresa_id AND f.estadia_id = NEW.estadia_id), 0)
       + COALESCE((SELECT sum(r.importe) FROM public.renglon_pactado r
                    WHERE r.empresa_id = NEW.empresa_id AND r.estadia_id = NEW.estadia_id AND r.estado = 'VIGENTE' AND r.liquidacion_id IS NULL), 0)
    INTO v_debe;
  IF v_cobrado > v_debe THEN
    RAISE EXCEPTION 'lo cobrado no pasa lo que debe la estadía' USING ERRCODE = '23514', CONSTRAINT = 'cobro_de_reserva_tope';
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER anulacion_con_resolucion BEFORE INSERT ON anulacion_de_cobro_de_reserva FOR EACH ROW EXECUTE FUNCTION anulacion_de_sena_resuelta();
-- Después de la validación de 0310 (los disparadores corren en orden alfabético).
CREATE TRIGGER devolucion_de_sena_a_favor BEFORE INSERT ON devolucion_de_cobro_de_reserva FOR EACH ROW EXECUTE FUNCTION devolucion_de_sena_a_favor();
CREATE TRIGGER resolucion_de_sena_alta BEFORE INSERT ON resolucion_de_sena FOR EACH ROW EXECUTE FUNCTION resolucion_de_sena_validar_alta();
CREATE TRIGGER resolucion_de_sena_solo_insercion BEFORE UPDATE ON resolucion_de_sena FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER resolucion_de_sena_sin_borrado BEFORE DELETE ON resolucion_de_sena FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER resolucion_de_sena_sin_truncate BEFORE TRUNCATE ON resolucion_de_sena FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER anulacion_de_resolucion_de_sena_alta BEFORE INSERT ON anulacion_de_resolucion_de_sena FOR EACH ROW EXECUTE FUNCTION anulacion_de_resolucion_de_sena_validar_alta();
CREATE TRIGGER anulacion_de_resolucion_de_sena_solo_insercion BEFORE UPDATE ON anulacion_de_resolucion_de_sena FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER anulacion_de_resolucion_de_sena_sin_borrado BEFORE DELETE ON anulacion_de_resolucion_de_sena FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER anulacion_de_resolucion_de_sena_sin_truncate BEFORE TRUNCATE ON anulacion_de_resolucion_de_sena FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

REVOKE ALL ON resolucion_de_sena, anulacion_de_resolucion_de_sena FROM PUBLIC;
REVOKE ALL ON FUNCTION sena_dejada_a_favor(uuid, uuid), resolucion_de_sena_validar_alta(), anulacion_de_resolucion_de_sena_validar_alta(), anulacion_de_sena_resuelta(),
  devolucion_de_sena_a_favor() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sena_dejada_a_favor(uuid, uuid) TO pedernal_app;
GRANT SELECT ON resolucion_de_sena, anulacion_de_resolucion_de_sena TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, estadia_id, cobro_id, tipo, importe, propuesto, motivo, asiento_id, huella, resuelto_por, resuelto_en) ON resolucion_de_sena TO pedernal_app;
GRANT INSERT (id, empresa_id, resolucion_id, asiento_id, motivo, anulado_por, anulado_en) ON anulacion_de_resolucion_de_sena TO pedernal_app;

ALTER TABLE resolucion_de_sena ENABLE ROW LEVEL SECURITY;
ALTER TABLE resolucion_de_sena FORCE ROW LEVEL SECURITY;
CREATE POLICY resolucion_de_sena_app_leer ON resolucion_de_sena FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY resolucion_de_sena_app_alta ON resolucion_de_sena FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
ALTER TABLE anulacion_de_resolucion_de_sena ENABLE ROW LEVEL SECURITY;
ALTER TABLE anulacion_de_resolucion_de_sena FORCE ROW LEVEL SECURITY;
CREATE POLICY anulacion_de_resolucion_de_sena_app_leer ON anulacion_de_resolucion_de_sena FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY anulacion_de_resolucion_de_sena_app_alta ON anulacion_de_resolucion_de_sena FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
