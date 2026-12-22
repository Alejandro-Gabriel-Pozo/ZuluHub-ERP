-- 0215_caja_fuerte: E1a (DEC-CAJ-127 y DEC-CAJ-129; dueño, 22/12/2026, «Sí, pasemos la caja fuerte a la app»). La caja fuerte es una entidad APARTE de la caja: no se abre ni se cierra, tiene un libro de solo
-- inserción y su saldo es la suma de sus movimientos, que nunca queda negativo. Pasar plata de la caja a la fuerte, o al revés, es un PAR atómico: un movimiento de efectivo de la caja (egreso o ingreso manual) y una fila
-- del libro, en la misma transacción.
--
-- ADITIVA: crea DOS tablas nuevas (`caja_fuerte`, `movimiento_de_caja_fuerte`) y un disparador DIFERIDO nuevo sobre `movimiento_caja` (el par: la pata de caja de un traspaso no puede quedar sin su fila en la fuerte,
-- y anularla exige anular esa fila). No cambia ninguna fila ni restricción existente ni rellena nada. El disparador nuevo solo mira los movimientos con clave de traspaso (`%\_caja\_fuerte\_%`) y las anulaciones
-- de un movimiento que el libro de la fuerte cita.
-- Reglas: solo inserción (nadie recibe UPDATE ni DELETE y los disparadores los frenan aun al dueño de la base), INSERT por columna, RLS activa y FORZADA por empresa, toda única con `empresa_id`, claves foráneas
-- compuestas, dinero numeric(18,2) acotado en ARS, `id` con `uuidv7()` (CLAUDE.md, desde 0180), ninguna función SECURITY DEFINER, `search_path` fijo.
-- Exclusión por caja fuerte: `pg_advisory_xact_lock` (no hace falta darle UPDATE a nadie para tomar un bloqueo). Bajo SERIALIZABLE además el detector de PostgreSQL frena las lecturas viejas.
-- Reversión: `migraciones/reversiones/0215_revertir_caja_fuerte.sql` — FRENA si hay filas (son movimientos de dinero: no se descartan sin decisión del dueño).
-- DEPENDE de 0001 (`solo_insercion`), 0027 (caja) y 0028 (`fecha_de_negocio_de`). Solo corre contra el Postgres local de las pruebas; nunca contra Neon (la aplica `migrar.yml`).

DO $$
BEGIN
  IF to_regclass('public.movimiento_caja') IS NULL OR to_regclass('public.sesion_caja') IS NULL OR to_regclass('public.caja') IS NULL
     OR to_regprocedure('public.fecha_de_negocio_de(uuid, uuid, timestamptz)') IS NULL OR to_regprocedure('pg_catalog.uuidv7()') IS NULL THEN
    RAISE EXCEPTION '0215 necesita 0027 y 0028 aplicadas antes y Postgres 18 (uuidv7)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.caja_fuerte') IS NOT NULL OR to_regclass('public.movimiento_de_caja_fuerte') IS NOT NULL THEN
    RAISE EXCEPTION '0215: las tablas de la caja fuerte ya existen (alguien las creó a mano); hay que revisarlas antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE caja_fuerte (
  id          uuid NOT NULL DEFAULT uuidv7(),
  empresa_id  uuid NOT NULL,
  sucursal_id uuid NOT NULL,
  nombre      text NOT NULL,
  creado_en   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT caja_fuerte_pkey PRIMARY KEY (empresa_id, id),
  CONSTRAINT caja_fuerte_id_sucursal_uk UNIQUE (id, empresa_id, sucursal_id),
  CONSTRAINT caja_fuerte_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT caja_fuerte_sucursal_fkey FOREIGN KEY (sucursal_id, empresa_id) REFERENCES sucursal (id, empresa_id),
  -- El mismo conjunto y largo que el nombre de una caja (`caja_nombre_ck`, 0027).
  CONSTRAINT caja_fuerte_nombre_ck CHECK (
    nombre = btrim(nombre) AND char_length(nombre) BETWEEN 1 AND 100
    AND nombre ~ '^[A-Za-zÀ-ÖØ-öø-ÿ0-9 .,;:!?¿¡()/%$#&''"°ºª+*_-]+$'
  )
);
CREATE UNIQUE INDEX caja_fuerte_nombre_uk ON caja_fuerte (empresa_id, sucursal_id, lower(nombre));

CREATE TABLE movimiento_de_caja_fuerte (
  id                 uuid NOT NULL DEFAULT uuidv7(),
  empresa_id         uuid NOT NULL,
  sucursal_id        uuid NOT NULL,
  caja_fuerte_id     uuid NOT NULL,
  clase              text NOT NULL,
  importe            numeric(18,2) NOT NULL,       -- con signo: entra a la fuerte > 0, sale < 0; un conteo que coincide es 0
  moneda             char(3) NOT NULL DEFAULT 'ARS',
  contado            numeric(18,2),                -- solo CONTEO: lo que se contó (el saldo del sistema es `contado - importe`)
  fecha_negocio      date NOT NULL,                -- la de la sesión de la pata de caja; si no hay pata, la de `registrado_en` en la sucursal (la fija la base)
  motivo             text,                         -- lo que escribe la persona; NULL solo en un conteo que coincide
  sesion_id          uuid,                         -- la sesión de la pata de caja
  movimiento_caja_id uuid,                         -- la pata de caja de un traspaso (o su anulación)
  anula_a            uuid,
  clave              text NOT NULL,
  huella             text NOT NULL,
  registrado_por     uuid NOT NULL,
  registrado_en      timestamptz NOT NULL,         -- el `ahora` de la aplicación, no now()
  creado_en          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT movimiento_de_caja_fuerte_pkey PRIMARY KEY (empresa_id, id),
  CONSTRAINT movimiento_de_caja_fuerte_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT movimiento_de_caja_fuerte_fuerte_fkey FOREIGN KEY (caja_fuerte_id, empresa_id, sucursal_id) REFERENCES caja_fuerte (id, empresa_id, sucursal_id),
  CONSTRAINT movimiento_de_caja_fuerte_persona_fkey FOREIGN KEY (registrado_por) REFERENCES persona (id),
  CONSTRAINT movimiento_de_caja_fuerte_movimiento_fkey FOREIGN KEY (movimiento_caja_id, empresa_id, sesion_id)
    REFERENCES movimiento_caja (id, empresa_id, sesion_id),
  CONSTRAINT movimiento_de_caja_fuerte_anula_fkey FOREIGN KEY (empresa_id, anula_a) REFERENCES movimiento_de_caja_fuerte (empresa_id, id),
  CONSTRAINT movimiento_de_caja_fuerte_anula_uk UNIQUE (empresa_id, anula_a),
  CONSTRAINT movimiento_de_caja_fuerte_clave_uk UNIQUE (empresa_id, clave),
  CONSTRAINT movimiento_de_caja_fuerte_pata_uk UNIQUE (empresa_id, movimiento_caja_id),
  CONSTRAINT movimiento_de_caja_fuerte_clase_ck CHECK (clase IN ('SALDO_INICIAL', 'DESDE_LA_CAJA', 'HACIA_LA_CAJA', 'CONTEO', 'ANULACION')),
  CONSTRAINT movimiento_de_caja_fuerte_moneda_ck CHECK (moneda = 'ARS'),
  CONSTRAINT movimiento_de_caja_fuerte_tope_ck CHECK (abs(importe) <= 999999999.99),
  CONSTRAINT movimiento_de_caja_fuerte_signo_ck CHECK (
    (clase = 'SALDO_INICIAL' AND importe >= 0) OR (clase = 'DESDE_LA_CAJA' AND importe > 0) OR (clase = 'HACIA_LA_CAJA' AND importe < 0)
    OR clase = 'CONTEO' OR (clase = 'ANULACION' AND importe <> 0)
  ),
  CONSTRAINT movimiento_de_caja_fuerte_contado_ck CHECK ((clase = 'CONTEO') = (contado IS NOT NULL) AND (contado IS NULL OR (contado >= 0 AND contado <= 999999999.99))),
  CONSTRAINT movimiento_de_caja_fuerte_anulacion_ck CHECK ((clase = 'ANULACION') = (anula_a IS NOT NULL)),
  CONSTRAINT movimiento_de_caja_fuerte_par_ck CHECK (
    (clase IN ('DESDE_LA_CAJA', 'HACIA_LA_CAJA', 'ANULACION')) = (movimiento_caja_id IS NOT NULL) AND (movimiento_caja_id IS NULL) = (sesion_id IS NULL)
  ),
  CONSTRAINT movimiento_de_caja_fuerte_motivo_ck CHECK (
    CASE WHEN motivo IS NULL THEN clase = 'CONTEO' AND importe = 0
    ELSE motivo = btrim(motivo) AND char_length(motivo) BETWEEN 1 AND 500
      AND motivo ~ '^[A-Za-zÀ-ÖØ-öø-ÿ0-9 .,;:!?¿¡()/%$#&''"°ºª+*_-]+$'
    END
  ),
  CONSTRAINT movimiento_de_caja_fuerte_clave_ck CHECK (clave ~ '^[A-Za-z0-9_-]{16,128}$'),
  CONSTRAINT movimiento_de_caja_fuerte_huella_ck CHECK (huella ~ '^[0-9a-f]{64}$')
);
CREATE UNIQUE INDEX movimiento_de_caja_fuerte_saldo_inicial_uk ON movimiento_de_caja_fuerte (empresa_id, caja_fuerte_id) WHERE clase = 'SALDO_INICIAL';
CREATE INDEX movimiento_de_caja_fuerte_libro_ix ON movimiento_de_caja_fuerte (empresa_id, caja_fuerte_id, registrado_en, id);

-- Alta: exclusión por fuerte, saldo inicial primero, saldo nunca negativo y la forma del par (la pata de caja es de efectivo, de la misma sucursal y por el importe opuesto).
CREATE FUNCTION movimiento_de_caja_fuerte_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_saldo numeric;
  v_pata record;
  v_original record;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('caja_fuerte:' || NEW.caja_fuerte_id::text, 0));
  PERFORM 1 FROM public.caja_fuerte f WHERE f.id = NEW.caja_fuerte_id AND f.empresa_id = NEW.empresa_id AND f.sucursal_id = NEW.sucursal_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'la caja fuerte no existe en esa sucursal' USING ERRCODE = '23503', CONSTRAINT = 'movimiento_de_caja_fuerte_fuerte_fkey';
  END IF;

  IF NEW.clase <> 'SALDO_INICIAL' AND NOT EXISTS (
    SELECT 1 FROM public.movimiento_de_caja_fuerte m WHERE m.empresa_id = NEW.empresa_id AND m.caja_fuerte_id = NEW.caja_fuerte_id AND m.clase = 'SALDO_INICIAL'
  ) THEN
    RAISE EXCEPTION 'la caja fuerte todavía no tiene saldo inicial' USING ERRCODE = '23514', CONSTRAINT = 'movimiento_de_caja_fuerte_sin_saldo_inicial';
  END IF;

  SELECT coalesce(sum(m.importe), 0) INTO v_saldo FROM public.movimiento_de_caja_fuerte m
   WHERE m.empresa_id = NEW.empresa_id AND m.caja_fuerte_id = NEW.caja_fuerte_id;
  IF v_saldo + NEW.importe < 0 THEN
    RAISE EXCEPTION 'el saldo de la caja fuerte quedaría negativo' USING ERRCODE = '23514', CONSTRAINT = 'movimiento_de_caja_fuerte_saldo_insuficiente';
  END IF;
  IF NEW.clase = 'CONTEO' AND NEW.contado IS DISTINCT FROM v_saldo + NEW.importe THEN
    RAISE EXCEPTION 'el conteo no cuadra con el saldo del sistema' USING ERRCODE = '23514', CONSTRAINT = 'movimiento_de_caja_fuerte_conteo_incoherente';
  END IF;

  IF NEW.movimiento_caja_id IS NOT NULL THEN
    SELECT mc.clase, mc.importe, mc.anula_a, mc.cuenta_de_cobro_id, mp.tipo AS tipo_de_medio, s.fecha_negocio, c.sucursal_id
      INTO v_pata
      FROM public.movimiento_caja mc
      JOIN public.medio_de_pago mp ON mp.id = mc.medio_de_pago_id AND mp.empresa_id = mc.empresa_id
      JOIN public.sesion_caja s ON s.id = mc.sesion_id AND s.empresa_id = mc.empresa_id
      JOIN public.caja c ON c.id = s.caja_id AND c.empresa_id = s.empresa_id
     WHERE mc.id = NEW.movimiento_caja_id AND mc.empresa_id = NEW.empresa_id AND mc.sesion_id = NEW.sesion_id;
    IF NOT FOUND OR v_pata.sucursal_id IS DISTINCT FROM NEW.sucursal_id OR v_pata.tipo_de_medio <> 'EFECTIVO' OR v_pata.cuenta_de_cobro_id IS NOT NULL
       OR v_pata.importe IS DISTINCT FROM -NEW.importe THEN
      RAISE EXCEPTION 'la pata de caja no corresponde (efectivo, misma sucursal e importe opuesto)' USING ERRCODE = '23514', CONSTRAINT = 'movimiento_de_caja_fuerte_pata_incoherente';
    END IF;
    IF NEW.clase = 'DESDE_LA_CAJA' AND v_pata.clase <> 'EGRESO_MANUAL' OR NEW.clase = 'HACIA_LA_CAJA' AND v_pata.clase <> 'INGRESO_MANUAL' THEN
      RAISE EXCEPTION 'la clase de la pata de caja no es la del traspaso' USING ERRCODE = '23514', CONSTRAINT = 'movimiento_de_caja_fuerte_pata_incoherente';
    END IF;
    NEW.fecha_negocio := v_pata.fecha_negocio;
  ELSE
    NEW.fecha_negocio := public.fecha_de_negocio_de(NEW.empresa_id, NEW.sucursal_id, NEW.registrado_en);
  END IF;

  -- Sin pata, `movimiento_de_caja_fuerte_par_ck` la rechaza después.
  IF NEW.clase = 'ANULACION' AND NEW.movimiento_caja_id IS NOT NULL THEN
    SELECT m.clase, m.importe, m.movimiento_caja_id, m.caja_fuerte_id INTO v_original
      FROM public.movimiento_de_caja_fuerte m WHERE m.empresa_id = NEW.empresa_id AND m.id = NEW.anula_a;
    IF NOT FOUND OR v_original.caja_fuerte_id <> NEW.caja_fuerte_id OR v_original.clase NOT IN ('DESDE_LA_CAJA', 'HACIA_LA_CAJA') OR v_original.importe <> -NEW.importe
       OR v_pata.clase <> 'ANULACION' OR v_pata.anula_a IS DISTINCT FROM v_original.movimiento_caja_id THEN
      RAISE EXCEPTION 'la anulación no corresponde a ese traspaso' USING ERRCODE = '23514', CONSTRAINT = 'movimiento_de_caja_fuerte_anulacion_incoherente';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER movimiento_de_caja_fuerte_alta BEFORE INSERT ON movimiento_de_caja_fuerte FOR EACH ROW EXECUTE FUNCTION movimiento_de_caja_fuerte_validar_alta();

-- El PAR, del lado de la caja (diferido: al confirmar). Una pata de traspaso sin su fila en la fuerte, o anularla sin anular esa fila, no confirma: no hay plata que salga de un lado y no entre al otro.
CREATE FUNCTION movimiento_caja_par_de_caja_fuerte() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.clase = 'ANULACION' THEN
    IF EXISTS (SELECT 1 FROM public.movimiento_de_caja_fuerte f WHERE f.empresa_id = NEW.empresa_id AND f.movimiento_caja_id = NEW.anula_a)
       AND NOT EXISTS (SELECT 1 FROM public.movimiento_de_caja_fuerte f WHERE f.empresa_id = NEW.empresa_id AND f.movimiento_caja_id = NEW.id AND f.clase = 'ANULACION') THEN
      RAISE EXCEPTION 'la anulación de un traspaso a la caja fuerte va junto con la de la fuerte' USING ERRCODE = '23514', CONSTRAINT = 'movimiento_caja_par_de_caja_fuerte';
    END IF;
  ELSIF NOT EXISTS (SELECT 1 FROM public.movimiento_de_caja_fuerte f WHERE f.empresa_id = NEW.empresa_id AND f.movimiento_caja_id = NEW.id) THEN
    RAISE EXCEPTION 'la pata de caja de un traspaso no tiene su fila en la caja fuerte' USING ERRCODE = '23514', CONSTRAINT = 'movimiento_caja_par_de_caja_fuerte';
  END IF;
  RETURN NULL;
END
$$;

CREATE CONSTRAINT TRIGGER movimiento_caja_par_de_caja_fuerte AFTER INSERT ON movimiento_caja DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.clase = 'ANULACION' OR NEW.clave_idempotencia LIKE 'egreso\_caja\_fuerte\_%' OR NEW.clave_idempotencia LIKE 'ingreso\_caja\_fuerte\_%')
  EXECUTE FUNCTION movimiento_caja_par_de_caja_fuerte();

-- Solo inserción, aun para el dueño de la base.
CREATE TRIGGER caja_fuerte_solo_insercion BEFORE UPDATE OR DELETE ON caja_fuerte FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER caja_fuerte_sin_truncate BEFORE TRUNCATE ON caja_fuerte FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER movimiento_de_caja_fuerte_solo_insercion BEFORE UPDATE OR DELETE ON movimiento_de_caja_fuerte FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER movimiento_de_caja_fuerte_sin_truncate BEFORE TRUNCATE ON movimiento_de_caja_fuerte FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

-- Privilegios: lectura e INSERT por columna; nadie recibe UPDATE ni DELETE. Solo la aplicación.
REVOKE ALL ON caja_fuerte, movimiento_de_caja_fuerte FROM PUBLIC;
GRANT SELECT ON caja_fuerte, movimiento_de_caja_fuerte TO pedernal_app;
GRANT INSERT (empresa_id, sucursal_id, nombre) ON caja_fuerte TO pedernal_app;
GRANT INSERT (empresa_id, sucursal_id, caja_fuerte_id, clase, importe, contado, motivo, sesion_id, movimiento_caja_id, anula_a, clave, huella, registrado_por, registrado_en)
  ON movimiento_de_caja_fuerte TO pedernal_app;

ALTER TABLE caja_fuerte ENABLE ROW LEVEL SECURITY;
ALTER TABLE caja_fuerte FORCE ROW LEVEL SECURITY;
CREATE POLICY caja_fuerte_app_leer ON caja_fuerte FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY caja_fuerte_app_alta ON caja_fuerte FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
ALTER TABLE movimiento_de_caja_fuerte ENABLE ROW LEVEL SECURITY;
ALTER TABLE movimiento_de_caja_fuerte FORCE ROW LEVEL SECURITY;
CREATE POLICY movimiento_de_caja_fuerte_app_leer ON movimiento_de_caja_fuerte FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
-- El alta ata `registrado_por` a quien actúa (COM-17), como `movimiento_caja_app_alta` (0027): un error de código no puede asentar un movimiento «a nombre de otro».
CREATE POLICY movimiento_de_caja_fuerte_app_alta ON movimiento_de_caja_fuerte FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND registrado_por = (SELECT app_persona_id()));
