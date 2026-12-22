-- 0213_cuenta_de_la_estadia: la CUENTA DE LA ESTADÍA (folio) y el pase de las noches pactadas a la cuenta (tramo T4 de la cadena del dinero de Reservas; plan v3 y PR-RES-hotel §8).
-- Es ADITIVA sobre la de los renglones pactados: cuatro tablas nuevas (`folio`, `vinculo_folio_estadia`, `liquidacion`, `cargo_de_folio`), una clave foránea nueva sobre `renglon_pactado.liquidacion_id`
-- (columna nula que nadie podía escribir) y el permiso de escribirla; ninguna función existente se reemplaza. No mueve plata: anota lo que se debe.
--
-- Reglas de esta migración (las mismas de 0001 a 0211 y la de los renglones):
--  * Su reversión es un script aparte, revisado: FRENA (55000) si alguna de las cuatro tablas tiene filas; se corre antes que la de los renglones.
--  * Ninguna función SECURITY DEFINER. Toda función fija `search_path` y califica sus tablas con `public.`. Nadie recibe DELETE ni TRUNCATE. INSERT y UPDATE por columna.
--    RLS activa y FORZADA; una política por comando. Toda clave foránea entre tablas de empresa es COMPUESTA. `id` con `uuidv7()`; dinero `numeric(18,2)` en `ARS`.
--  * DEPENDE de 0001 (`fecha_de_negocio`, sucursal), 0007 (`hora_de_corte`), 0034 (`parte`), 0173 (`estadia`) y los renglones pactados.
--
-- Decisiones de diseño (probadas por `test/integracion/reservas-cuenta-migracion.test.ts`):
--  F1. La cuenta es de UNA sucursal y tiene un responsable identificado (ni alta rápida ni anonimizado). Una estadía tiene a lo sumo una cuenta principal. Nace ABIERTA; hoy NADIE puede cerrarla
--      (sin permiso de columna sobre el estado): el cierre con cobro es un tramo posterior, que reemplaza `folio_validar_cambio`.
--  F2. Un cargo es una noche pasada a la cuenta, con su importe exacto. La noche NO DORMIDA (salida anticipada) va como cargo aparte (`NOCHE_NO_DORMIDA`, el motivo está en el pacto que la marcó)
--      y solo con la estadía finalizada: mientras está en casa puede volver a dormirse. Una noche pasada antes de marcarse conserva su único cargo.
--      No se edita ni se borra: se anula con un cargo INVERSO que lo referencia. Una noche no se carga dos veces.
--  F3. DIFERIDO AL COMMIT: un renglón vigente pasado a la cuenta tiene exactamente un cargo vivo; uno anulado, ninguno (no se quita una noche cargada sin su contraasiento).
--  F4. Cargar y cerrar se serializan sobre la fila de la cuenta: nunca un cargo en una cuenta cerrada.
--  F5. La fecha de negocio del cargo la fija la BASE: el instante en la zona de la empresa menos la hora de corte de la sucursal.
--  F6. Cerrar (D-44): no se cierra con noches sin precio o sin pasar de una estadía terminada ni con saldo distinto de cero.

DO $$
BEGIN
  IF to_regclass('public.renglon_pactado') IS NULL OR to_regclass('public.estadia') IS NULL OR to_regclass('public.parte') IS NULL OR to_regclass('public.sucursal') IS NULL
     OR to_regprocedure('public.fecha_de_negocio(timestamptz, text, time without time zone)') IS NULL OR to_regprocedure('public.solo_insercion()') IS NULL
     OR to_regprocedure('public.sin_borrado()') IS NULL OR to_regprocedure('public.fijar_version_y_fecha()') IS NULL OR to_regprocedure('public.empresa_operable(uuid)') IS NULL
     OR to_regprocedure('public.app_persona_id()') IS NULL OR to_regprocedure('public.app_empresa_id()') IS NULL OR to_regprocedure('pg_catalog.uuidv7()') IS NULL THEN
    RAISE EXCEPTION 'la cuenta de la estadía requiere 0001, 0007, 0034, 0173 y los renglones pactados aplicados antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.folio') IS NOT NULL OR to_regclass('public.vinculo_folio_estadia') IS NOT NULL OR to_regclass('public.liquidacion') IS NOT NULL
     OR to_regclass('public.cargo_de_folio') IS NOT NULL THEN
    RAISE EXCEPTION 'la cuenta de la estadía nace en esta migración: alguna de sus tablas ya existe (alguien la creó a mano); hay que revisarla antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE folio (
  id                   uuid NOT NULL DEFAULT uuidv7(),   -- lo manda la app: es la idempotencia de la apertura
  empresa_id           uuid NOT NULL,
  sucursal_id          uuid NOT NULL,
  responsable_parte_id uuid NOT NULL,                    -- quien paga; de él salen los datos del receptor al facturar
  estado               text NOT NULL DEFAULT 'ABIERTO',
  abierto_por          uuid NOT NULL,
  abierto_en           timestamptz NOT NULL,
  cerrado_por          uuid,
  cerrado_en           timestamptz,
  creado_en            timestamptz NOT NULL DEFAULT now(),
  actualizado_en       timestamptz NOT NULL DEFAULT now(),
  version              integer NOT NULL DEFAULT 1,
  CONSTRAINT folio_pkey PRIMARY KEY (id),
  CONSTRAINT folio_id_empresa_sucursal_uk UNIQUE (id, empresa_id, sucursal_id),
  CONSTRAINT folio_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT folio_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES sucursal (id, empresa_id),
  CONSTRAINT folio_responsable_fkey FOREIGN KEY (responsable_parte_id, empresa_id) REFERENCES parte (id, empresa_id),
  CONSTRAINT folio_abierto_por_fkey FOREIGN KEY (abierto_por) REFERENCES persona (id),
  CONSTRAINT folio_cerrado_por_fkey FOREIGN KEY (cerrado_por) REFERENCES persona (id),
  CONSTRAINT folio_estado_ck CHECK (estado IN ('ABIERTO', 'CERRADO')),
  CONSTRAINT folio_cierre_ck CHECK ((estado = 'CERRADO') = (cerrado_por IS NOT NULL) AND (estado = 'CERRADO') = (cerrado_en IS NOT NULL))
);

CREATE TABLE vinculo_folio_estadia (
  empresa_id  uuid NOT NULL,
  sucursal_id uuid NOT NULL,
  folio_id    uuid NOT NULL,
  estadia_id  uuid NOT NULL,
  principal   boolean NOT NULL,
  creado_en   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT vinculo_folio_estadia_pkey PRIMARY KEY (empresa_id, folio_id, estadia_id),
  CONSTRAINT vinculo_folio_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT vinculo_folio_fkey FOREIGN KEY (folio_id, empresa_id, sucursal_id) REFERENCES folio (id, empresa_id, sucursal_id),
  CONSTRAINT vinculo_estadia_fkey FOREIGN KEY (estadia_id, empresa_id, sucursal_id) REFERENCES estadia (id, empresa_id, sucursal_id)
);
CREATE UNIQUE INDEX folio_principal_uk ON vinculo_folio_estadia (empresa_id, estadia_id) WHERE (principal);

CREATE TABLE liquidacion (               -- un «pasar las noches a la cuenta»: clave y huella
  id          uuid NOT NULL DEFAULT uuidv7(),
  empresa_id  uuid NOT NULL,
  sucursal_id uuid NOT NULL,
  folio_id    uuid NOT NULL,
  estadia_id  uuid NOT NULL,
  huella      text NOT NULL,
  hecha_por   uuid NOT NULL,
  hecha_en    timestamptz NOT NULL,
  creado_en   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT liquidacion_pkey PRIMARY KEY (id),
  CONSTRAINT liquidacion_id_empresa_estadia_uk UNIQUE (id, empresa_id, estadia_id),
  CONSTRAINT liquidacion_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT liquidacion_vinculo_fkey FOREIGN KEY (empresa_id, folio_id, estadia_id) REFERENCES vinculo_folio_estadia (empresa_id, folio_id, estadia_id),
  CONSTRAINT liquidacion_hecha_por_fkey FOREIGN KEY (hecha_por) REFERENCES persona (id),
  CONSTRAINT liquidacion_huella_ck CHECK (huella ~ '^[0-9a-f]{64}$')
);

ALTER TABLE renglon_pactado
  ADD CONSTRAINT renglon_liquidacion_fkey FOREIGN KEY (liquidacion_id, empresa_id, estadia_id) REFERENCES liquidacion (id, empresa_id, estadia_id);

CREATE TABLE cargo_de_folio (
  id             uuid NOT NULL DEFAULT uuidv7(),
  empresa_id     uuid NOT NULL,
  sucursal_id    uuid NOT NULL,
  folio_id       uuid NOT NULL,
  origen         text NOT NULL,                   -- hoy solo noches; consumos, penalidades y ajustes amplían la lista en sus tramos
  estadia_id     uuid NOT NULL,
  renglon_id     uuid NOT NULL,
  producto_id    uuid NOT NULL,
  importe        numeric(18,2) NOT NULL,          -- el inverso lleva el negativo
  moneda         char(3) NOT NULL DEFAULT 'ARS',
  fecha_negocio  date NOT NULL,                   -- la fija la base (F5)
  cargado_por    uuid NOT NULL,
  cargado_en     timestamptz NOT NULL,
  anula_cargo_id uuid,                            -- este cargo es el inverso de aquel
  anulado_por_id uuid,                            -- este cargo quedó anulado por aquel
  creado_en      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cargo_de_folio_pkey PRIMARY KEY (id),
  CONSTRAINT cargo_id_empresa_folio_uk UNIQUE (id, empresa_id, folio_id),
  CONSTRAINT cargo_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT cargo_folio_fkey FOREIGN KEY (folio_id, empresa_id, sucursal_id) REFERENCES folio (id, empresa_id, sucursal_id),
  CONSTRAINT cargo_renglon_fkey FOREIGN KEY (renglon_id, empresa_id, estadia_id) REFERENCES renglon_pactado (id, empresa_id, estadia_id),
  CONSTRAINT cargo_vinculo_fkey FOREIGN KEY (empresa_id, folio_id, estadia_id) REFERENCES vinculo_folio_estadia (empresa_id, folio_id, estadia_id),
  CONSTRAINT cargo_producto_fkey FOREIGN KEY (producto_id, empresa_id) REFERENCES producto (id, empresa_id),
  CONSTRAINT cargo_cargado_por_fkey FOREIGN KEY (cargado_por) REFERENCES persona (id),
  CONSTRAINT cargo_anula_fkey FOREIGN KEY (anula_cargo_id, empresa_id, folio_id) REFERENCES cargo_de_folio (id, empresa_id, folio_id),
  CONSTRAINT cargo_anulado_por_fkey FOREIGN KEY (anulado_por_id, empresa_id, folio_id) REFERENCES cargo_de_folio (id, empresa_id, folio_id) DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT cargo_origen_ck CHECK (origen IN ('NOCHE_LIQUIDADA', 'NOCHE_NO_DORMIDA')),
  CONSTRAINT cargo_moneda_ck CHECK (moneda = 'ARS'),
  CONSTRAINT cargo_importe_ck CHECK (importe > -1000000000 AND importe < 1000000000),
  CONSTRAINT cargo_signo_ck CHECK (
    (anula_cargo_id IS NULL AND importe >= 0) OR (anula_cargo_id IS NOT NULL AND importe <= 0 AND anulado_por_id IS NULL)
  )
);
CREATE UNIQUE INDEX cargo_por_renglon_uk ON cargo_de_folio (empresa_id, renglon_id) WHERE (anula_cargo_id IS NULL AND anulado_por_id IS NULL);
CREATE UNIQUE INDEX cargo_anulacion_uk ON cargo_de_folio (empresa_id, anula_cargo_id) WHERE (anula_cargo_id IS NOT NULL);
CREATE INDEX cargo_por_folio_idx ON cargo_de_folio (empresa_id, folio_id);
CREATE INDEX cargo_por_estadia_idx ON cargo_de_folio (empresa_id, estadia_id);

-- ---------------------------------------------------------------------------------------------
-- Disparadores
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION folio_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.abierto_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la cuenta la abre la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'folio_persona_del_contexto';
  END IF;
  IF NEW.estado <> 'ABIERTO' THEN
    RAISE EXCEPTION 'una cuenta nace abierta' USING ERRCODE = '23514', CONSTRAINT = 'folio_nace_abierto';
  END IF;
  -- El responsable se toma FOR SHARE: anonimizarlo a la vez espera, y después se ve.
  PERFORM 1 FROM public.parte p
    WHERE p.id = NEW.responsable_parte_id AND p.empresa_id = NEW.empresa_id AND p.estado = 'ACTIVA' AND NOT p.es_atajo FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'el responsable de la cuenta es un cliente identificado' USING ERRCODE = '23514', CONSTRAINT = 'folio_responsable_identificado';
  END IF;
  RETURN NEW;
END
$$;

-- F1 y F6: la identidad no cambia, una cuenta cerrada no cambia y no se cierra con noches sin pasar ni con saldo. El cierre con cobro reemplaza esta función.
CREATE FUNCTION folio_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.responsable_parte_id IS DISTINCT FROM OLD.responsable_parte_id OR NEW.abierto_por IS DISTINCT FROM OLD.abierto_por
     OR NEW.abierto_en IS DISTINCT FROM OLD.abierto_en OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'la identidad de una cuenta no cambia' USING ERRCODE = '23514', CONSTRAINT = 'folio_inmutable';
  END IF;
  IF OLD.estado = 'CERRADO' THEN
    RAISE EXCEPTION 'una cuenta cerrada no cambia' USING ERRCODE = '23514', CONSTRAINT = 'folio_cerrado';
  END IF;
  IF NEW.estado = 'CERRADO' THEN
    IF NEW.cerrado_por IS DISTINCT FROM public.app_persona_id() THEN
      RAISE EXCEPTION 'la cuenta la cierra la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'folio_persona_del_contexto';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.vinculo_folio_estadia v
        JOIN public.estadia e ON e.id = v.estadia_id AND e.empresa_id = v.empresa_id
        JOIN public.renglon_pactado r ON r.estadia_id = e.id AND r.empresa_id = e.empresa_id
       WHERE v.folio_id = NEW.id AND v.empresa_id = NEW.empresa_id AND e.estado = 'FINALIZADA' AND r.estado = 'VIGENTE' AND r.liquidacion_id IS NULL
    ) THEN
      RAISE EXCEPTION 'quedan noches sin pasar a la cuenta' USING ERRCODE = '23514', CONSTRAINT = 'folio_noches_sin_pasar';
    END IF;
    -- Una noche sin precio no se puede pasar: mientras quede alguna en una estadía terminada, la cuenta no se cierra.
    IF EXISTS (
      SELECT 1 FROM public.vinculo_folio_estadia v
        JOIN public.estadia e ON e.id = v.estadia_id AND e.empresa_id = v.empresa_id
        CROSS JOIN LATERAL generate_series(e.entrada, e.salida - 1, interval '1 day') AS n(noche)
       WHERE v.folio_id = NEW.id AND v.empresa_id = NEW.empresa_id AND e.estado = 'FINALIZADA'
         AND NOT EXISTS (
           SELECT 1 FROM public.renglon_pactado r
            WHERE r.estadia_id = e.id AND r.empresa_id = e.empresa_id AND r.estado = 'VIGENTE' AND r.noche = n.noche::date)
    ) THEN
      RAISE EXCEPTION 'quedan noches sin precio' USING ERRCODE = '23514', CONSTRAINT = 'folio_noches_sin_precio';
    END IF;
    IF (SELECT COALESCE(sum(c.importe), 0) FROM public.cargo_de_folio c WHERE c.folio_id = NEW.id AND c.empresa_id = NEW.empresa_id) <> 0 THEN
      RAISE EXCEPTION 'una cuenta no se cierra con saldo' USING ERRCODE = '23514', CONSTRAINT = 'folio_con_saldo';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION liquidacion_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.hecha_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'las noches las pasa la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'liquidacion_persona_del_contexto';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION cargo_de_folio_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_estado_del_folio text;
  v_zona text;
  v_corte time;
BEGIN
  IF NEW.cargado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el cargo lo hace la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'cargo_persona_del_contexto';
  END IF;
  IF NEW.anulado_por_id IS NOT NULL THEN
    RAISE EXCEPTION 'un cargo nace vivo' USING ERRCODE = '23514', CONSTRAINT = 'cargo_nace_vivo';
  END IF;
  -- F4: cargar y cerrar se serializan sobre la fila de la cuenta.
  SELECT f.estado INTO v_estado_del_folio FROM public.folio f WHERE f.id = NEW.folio_id AND f.empresa_id = NEW.empresa_id FOR SHARE;
  IF v_estado_del_folio IS DISTINCT FROM 'ABIERTO' THEN
    RAISE EXCEPTION 'una cuenta cerrada no admite cargos' USING ERRCODE = '23514', CONSTRAINT = 'cargo_cuenta_cerrada';
  END IF;
  IF NEW.anula_cargo_id IS NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.renglon_pactado r
        JOIN public.estadia e ON e.id = r.estadia_id AND e.empresa_id = r.empresa_id
       WHERE r.id = NEW.renglon_id AND r.empresa_id = NEW.empresa_id AND r.estado = 'VIGENTE' AND r.liquidacion_id IS NOT NULL
         AND r.producto_id = NEW.producto_id AND r.importe = NEW.importe AND e.estado IN ('EN_CASA', 'FINALIZADA')
         AND CASE WHEN r.no_dormida_por_pacto_id IS NULL THEN NEW.origen = 'NOCHE_LIQUIDADA' ELSE NEW.origen = 'NOCHE_NO_DORMIDA' AND e.estado = 'FINALIZADA' END
    ) THEN
      RAISE EXCEPTION 'el cargo es una noche pasada a la cuenta, con su importe' USING ERRCODE = '23514', CONSTRAINT = 'cargo_de_su_renglon';
    END IF;
  ELSE
    IF NOT EXISTS (
      SELECT 1 FROM public.cargo_de_folio c
       WHERE c.id = NEW.anula_cargo_id AND c.empresa_id = NEW.empresa_id AND c.folio_id = NEW.folio_id AND c.anula_cargo_id IS NULL
         AND c.renglon_id = NEW.renglon_id AND c.producto_id = NEW.producto_id AND c.importe = -NEW.importe AND c.origen = NEW.origen
    ) THEN
      RAISE EXCEPTION 'el inverso es el negativo exacto de un cargo, de la misma noche' USING ERRCODE = '23514', CONSTRAINT = 'cargo_inverso_exacto';
    END IF;
  END IF;
  -- F5: la fecha de negocio la fija la base.
  SELECT e.zona_horaria, s.hora_de_corte INTO v_zona, v_corte
    FROM public.empresa e JOIN public.sucursal s ON s.empresa_id = e.id
   WHERE e.id = NEW.empresa_id AND s.id = NEW.sucursal_id;
  NEW.fecha_negocio := public.fecha_de_negocio(NEW.cargado_en, v_zona, v_corte);
  RETURN NEW;
END
$$;

CREATE FUNCTION cargo_de_folio_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF (to_jsonb(NEW) - 'anulado_por_id') IS DISTINCT FROM (to_jsonb(OLD) - 'anulado_por_id') OR OLD.anulado_por_id IS NOT NULL OR NEW.anulado_por_id IS NULL THEN
    RAISE EXCEPTION 'un cargo no cambia: se anula una vez con su inverso' USING ERRCODE = '23514', CONSTRAINT = 'cargo_inmutable';
  END IF;
  RETURN NEW;
END
$$;

-- F2 y F3 (diferido al COMMIT): los renglones y los cargos no se contradicen. Se verifica desde las DOS tablas y se lee la fila de ahora.
CREATE FUNCTION cargo_verificar_renglon() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_renglon uuid;
  v_vigente boolean;
  v_vivos bigint;
BEGIN
  IF TG_TABLE_NAME = 'renglon_pactado' THEN
    v_renglon := NEW.id;
  ELSE
    v_renglon := NEW.renglon_id;
    IF EXISTS (
      SELECT 1 FROM public.cargo_de_folio c
       WHERE c.empresa_id = NEW.empresa_id AND c.renglon_id = v_renglon
         AND ((c.anulado_por_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.cargo_de_folio i WHERE i.id = c.anulado_por_id AND i.empresa_id = c.empresa_id AND i.anula_cargo_id = c.id))
           OR (c.anula_cargo_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.cargo_de_folio o WHERE o.id = c.anula_cargo_id AND o.empresa_id = c.empresa_id AND o.anulado_por_id = c.id)))
    ) THEN
      RAISE EXCEPTION 'un cargo anulado y su inverso se corresponden' USING ERRCODE = '23514', CONSTRAINT = TG_NAME;
    END IF;
  END IF;
  SELECT (r.estado = 'VIGENTE' AND r.liquidacion_id IS NOT NULL) INTO v_vigente FROM public.renglon_pactado r WHERE r.id = v_renglon AND r.empresa_id = NEW.empresa_id;
  SELECT count(*) INTO v_vivos FROM public.cargo_de_folio c
   WHERE c.empresa_id = NEW.empresa_id AND c.renglon_id = v_renglon AND c.anula_cargo_id IS NULL AND c.anulado_por_id IS NULL;
  IF v_vivos <> (CASE WHEN v_vigente THEN 1 ELSE 0 END) THEN
    RAISE EXCEPTION 'una noche pasada a la cuenta tiene exactamente un cargo, y una quitada ninguno' USING ERRCODE = '23514', CONSTRAINT = TG_NAME;
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER folio_alta BEFORE INSERT ON folio FOR EACH ROW EXECUTE FUNCTION folio_validar_alta();
CREATE TRIGGER folio_cambio BEFORE UPDATE ON folio FOR EACH ROW EXECUTE FUNCTION folio_validar_cambio();
CREATE TRIGGER folio_version BEFORE UPDATE ON folio FOR EACH ROW EXECUTE FUNCTION fijar_version_y_fecha();
CREATE TRIGGER folio_sin_borrado BEFORE DELETE ON folio FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER folio_sin_truncate BEFORE TRUNCATE ON folio FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

CREATE TRIGGER vinculo_folio_solo_insercion BEFORE UPDATE ON vinculo_folio_estadia FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER vinculo_folio_sin_borrado BEFORE DELETE ON vinculo_folio_estadia FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER vinculo_folio_sin_truncate BEFORE TRUNCATE ON vinculo_folio_estadia FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

CREATE TRIGGER liquidacion_alta BEFORE INSERT ON liquidacion FOR EACH ROW EXECUTE FUNCTION liquidacion_validar_alta();
CREATE TRIGGER liquidacion_solo_insercion BEFORE UPDATE ON liquidacion FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER liquidacion_sin_borrado BEFORE DELETE ON liquidacion FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER liquidacion_sin_truncate BEFORE TRUNCATE ON liquidacion FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

CREATE TRIGGER cargo_de_folio_alta BEFORE INSERT ON cargo_de_folio FOR EACH ROW EXECUTE FUNCTION cargo_de_folio_validar_alta();
CREATE TRIGGER cargo_de_folio_cambio BEFORE UPDATE ON cargo_de_folio FOR EACH ROW EXECUTE FUNCTION cargo_de_folio_validar_cambio();
CREATE TRIGGER cargo_de_folio_sin_borrado BEFORE DELETE ON cargo_de_folio FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER cargo_de_folio_sin_truncate BEFORE TRUNCATE ON cargo_de_folio FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

CREATE CONSTRAINT TRIGGER cargo_coherente AFTER INSERT OR UPDATE ON cargo_de_folio
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION cargo_verificar_renglon();
CREATE CONSTRAINT TRIGGER renglon_cargado_coherente AFTER INSERT OR UPDATE ON renglon_pactado
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION cargo_verificar_renglon();

-- ---------------------------------------------------------------------------------------------
-- Privilegios: por columna, y nadie recibe DELETE. Solo la aplicación.
-- ---------------------------------------------------------------------------------------------
REVOKE ALL ON folio, vinculo_folio_estadia, liquidacion, cargo_de_folio FROM PUBLIC;
GRANT SELECT ON folio, vinculo_folio_estadia, liquidacion, cargo_de_folio TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, responsable_parte_id, abierto_por, abierto_en) ON folio TO pedernal_app;
-- Solo para que la fila se pueda tomar `FOR UPDATE`: nadie escribe la versión ni el estado.
GRANT UPDATE (version) ON folio TO pedernal_app;
GRANT INSERT (empresa_id, sucursal_id, folio_id, estadia_id, principal) ON vinculo_folio_estadia TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, folio_id, estadia_id, huella, hecha_por, hecha_en) ON liquidacion TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, folio_id, origen, estadia_id, renglon_id, producto_id, importe, cargado_por, cargado_en, anula_cargo_id) ON cargo_de_folio TO pedernal_app;
GRANT UPDATE (anulado_por_id) ON cargo_de_folio TO pedernal_app;
GRANT UPDATE (liquidacion_id) ON renglon_pactado TO pedernal_app;

-- ---------------------------------------------------------------------------------------------
-- Aislamiento: RLS activa y forzada, una política por comando
-- ---------------------------------------------------------------------------------------------
ALTER TABLE folio ENABLE ROW LEVEL SECURITY;
ALTER TABLE folio FORCE ROW LEVEL SECURITY;
ALTER TABLE vinculo_folio_estadia ENABLE ROW LEVEL SECURITY;
ALTER TABLE vinculo_folio_estadia FORCE ROW LEVEL SECURITY;
ALTER TABLE liquidacion ENABLE ROW LEVEL SECURITY;
ALTER TABLE liquidacion FORCE ROW LEVEL SECURITY;
ALTER TABLE cargo_de_folio ENABLE ROW LEVEL SECURITY;
ALTER TABLE cargo_de_folio FORCE ROW LEVEL SECURITY;

CREATE POLICY folio_app_leer ON folio FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY folio_app_alta ON folio FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY folio_app_cambiar ON folio FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY vinculo_folio_app_leer ON vinculo_folio_estadia FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY vinculo_folio_app_alta ON vinculo_folio_estadia FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY liquidacion_app_leer ON liquidacion FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY liquidacion_app_alta ON liquidacion FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY cargo_app_leer ON cargo_de_folio FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY cargo_app_alta ON cargo_de_folio FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY cargo_app_cambiar ON cargo_de_folio FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
