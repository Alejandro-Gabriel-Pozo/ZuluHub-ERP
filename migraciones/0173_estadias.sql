-- 0173_estadias: la ESTADÍA (reserva de una habitación por noches) y su ciclo: confirmada → en casa → finalizada, o cancelada, o no se presentó (Reservas; especificación B.6 y G.1 del repositorio de
-- documentos; supuestos del dueño del 12/12/2026: el titular lleva nombre, teléfono y correo opcionales, documento OPCIONAL; el operador crea, entra, sale y marca no-show; sin cobrar ni emitir desde Reservas).
-- Es ADITIVA sobre 0172: una tabla nueva (`estadia`) y dos cambios COMPATIBLES HACIA ATRÁS en `ocupacion_de_agenda` (el bloqueo deja de ser obligatorio: o es de un bloqueo o es de una estadía,
-- exactamente una; y se suman los motivos de liberación de las estadías). Ningún dato existente cambia.
--
-- Reglas de esta migración (las mismas de 0001 a 0172):
--  * Su reversión es un script aparte, revisado y DESTRUCTIVO si hay datos: `migraciones/reversiones/0173_revertir_estadias.sql`. El ejecutor no la aplica y frena si hay estadías o si alguna
--    ocupación es de una estadía. Devuelve `ocupacion_de_agenda` a como la dejó 0172.
--  * Ninguna función SECURITY DEFINER. Toda función fija `search_path = pg_catalog, public, pg_temp` y califica sus tablas con `public.`.
--  * Nadie recibe DELETE ni TRUNCATE; los disparadores los frenan aun al dueño de la base. Una estadía no se borra: se cancela, no se presentó o finaliza, con quién y cuándo.
--    INSERT y UPDATE por columna. RLS activa y FORZADA; una política por comando, ninguna `FOR ALL`. Solo la aplicación recibe privilegios.
--  * Toda única de una tabla con `empresa_id` lo incluye y toda clave foránea entre tablas de empresa es COMPUESTA: una estadía de otra empresa o de otra sucursal no se puede cargar.
--  * La persona que actúa es la del contexto firmado (`app_persona_id()`), nunca la que mande el navegador. La auditoría la escribe el caso de uso en la misma transacción.
--  * Los textos se validan con la LISTA DE PERMITIDOS de 0025 (`texto_de_catalogo_valido`); el dinero es `numeric(18,2)` en pesos (`ARS`), nunca un decimal flotante.
--  * DEPENDE de 0001, 0009 (`cuit_valido`), 0025 y 0172; se comprueba al empezar.
--
-- Decisiones de diseño (probadas por `test/integracion/reservas-estadias-migracion.test.ts`):
--  E1. Las noches de una estadía son `[entrada, salida)`: la noche del día `salida` NO se ocupa. De 1 a 366 noches; siempre hay al menos una (una salida el mismo día de la entrada cuenta la primera noche).
--  E2. Estados y transiciones (las impone `estadia_validar_cambio`, no el caso de uso leyendo): CONFIRMADA → EN_CASA | CANCELADA | NO_SHOW; EN_CASA → FINALIZADA. Los otros tres son finales y
--      no cambian nunca más. Cada estado exige sus columnas de quién y cuándo, y los demás estados no las llevan.
--  E3. Datos que se corrigen (titular, teléfono, correo, documento, personas, importe, nota) solo mientras la estadía está CONFIRMADA o EN_CASA. Las fechas y la habitación cambian solo al reprogramar
--      (CONFIRMADA) o, con el huésped adentro, la salida y la habitación; la entrada ya registrada no se mueve. La versión sube sola.
--  E4. Una estadía ocupa su habitación a través de `ocupacion_de_agenda` (la misma exclusión de 0172: dos cosas vigentes en la misma habitación y noche son imposibles aunque se pidan a la vez).
--      DIFERIDO AL COMMIT: las ocupaciones vigentes de una estadía son exactamente `[entrada, salida)` si está CONFIRMADA, EN_CASA o FINALIZADA, y ninguna si está CANCELADA o NO_SHOW; y la
--      última noche está en la habitación actual de la estadía. Se verifica desde las dos tablas.
--  E5. Una ocupación se libera una sola vez, con su motivo: BLOQUEO_LEVANTADO (bloqueo), o ESTADIA_CANCELADA, NO_SHOW, SALIDA_ANTICIPADA, ESTADIA_REPROGRAMADA (estadía).

DO $$
BEGIN
  IF to_regclass('public.empresa') IS NULL OR to_regclass('public.sucursal') IS NULL OR to_regclass('public.persona') IS NULL
     OR to_regclass('public.recurso') IS NULL OR to_regclass('public.bloqueo') IS NULL OR to_regclass('public.ocupacion_de_agenda') IS NULL
     OR to_regprocedure('public.fijar_version_y_fecha()') IS NULL OR to_regprocedure('public.sin_borrado()') IS NULL
     OR to_regprocedure('public.empresa_operable(uuid)') IS NULL OR to_regprocedure('public.app_persona_id()') IS NULL
     OR to_regprocedure('public.app_empresa_id()') IS NULL OR to_regprocedure('public.cuit_valido(text)') IS NULL
     OR to_regprocedure('public.texto_de_catalogo_valido(text, integer)') IS NULL THEN
    RAISE EXCEPTION 'las estadías requieren 0001, 0009, 0025 y 0172 aplicadas antes (habitación, ocupación de agenda, funciones de contexto, de borrado y de texto)'
      USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.estadia') IS NOT NULL THEN
    RAISE EXCEPTION 'las estadías nacen en 0173: la tabla ya existe (alguien la creó a mano); hay que revisarla antes de migrar'
      USING ERRCODE = '55000';
  END IF;
END
$$;

-- ---------------------------------------------------------------------------------------------
-- La estadía
-- ---------------------------------------------------------------------------------------------
CREATE TABLE estadia (
  id                      uuid NOT NULL DEFAULT gen_random_uuid(),   -- lo manda la app: es la idempotencia del alta
  empresa_id              uuid NOT NULL,
  sucursal_id             uuid NOT NULL,
  recurso_id              uuid NOT NULL,                              -- la habitación de hoy (la de la última noche)
  entrada                 date NOT NULL,                              -- la primera noche
  salida                  date NOT NULL,                              -- el primer día libre otra vez (la noche de ese día NO se ocupa)
  titular                 text NOT NULL,
  telefono                text,
  email                   text,
  documento_tipo          text,
  documento_numero        text,
  adultos                 smallint NOT NULL,
  menores                 smallint NOT NULL DEFAULT 0,
  importe_pactado         numeric(18,2),
  moneda                  char(3) NOT NULL DEFAULT 'ARS',
  nota                    text,
  estado                  text NOT NULL DEFAULT 'CONFIRMADA',
  creada_por              uuid NOT NULL,
  dado_de_alta_en         timestamptz NOT NULL,                       -- el `ahora` de la aplicación, no now()
  entrada_registrada_por  uuid,
  entrada_registrada_en   timestamptz,
  salida_registrada_por   uuid,
  salida_registrada_en    timestamptz,
  cancelada_por           uuid,
  cancelada_en            timestamptz,
  motivo_de_cancelacion   text,
  no_show_por             uuid,
  no_show_en              timestamptz,
  creado_en               timestamptz NOT NULL DEFAULT now(),
  actualizado_en          timestamptz NOT NULL DEFAULT now(),
  version                 integer NOT NULL DEFAULT 1,
  CONSTRAINT estadia_pkey PRIMARY KEY (id),
  CONSTRAINT estadia_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT estadia_id_empresa_sucursal_uk UNIQUE (id, empresa_id, sucursal_id),
  CONSTRAINT estadia_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT estadia_recurso_fkey FOREIGN KEY (recurso_id, empresa_id, sucursal_id) REFERENCES recurso (id, empresa_id, sucursal_id),
  CONSTRAINT estadia_creada_por_fkey FOREIGN KEY (creada_por) REFERENCES persona (id),
  CONSTRAINT estadia_entrada_registrada_por_fkey FOREIGN KEY (entrada_registrada_por) REFERENCES persona (id),
  CONSTRAINT estadia_salida_registrada_por_fkey FOREIGN KEY (salida_registrada_por) REFERENCES persona (id),
  CONSTRAINT estadia_cancelada_por_fkey FOREIGN KEY (cancelada_por) REFERENCES persona (id),
  CONSTRAINT estadia_no_show_por_fkey FOREIGN KEY (no_show_por) REFERENCES persona (id),
  CONSTRAINT estadia_fechas_ck CHECK (
    entrada BETWEEN date '2000-01-01' AND date '2200-12-31'
    AND salida > entrada AND salida <= entrada + 366
  ),
  CONSTRAINT estadia_titular_ck CHECK (texto_de_catalogo_valido(titular, 120)),
  -- Mismas reglas que el teléfono y el correo de una parte (0034): lo que escribe el hotel para encontrar al huésped.
  CONSTRAINT estadia_telefono_ck CHECK (telefono IS NULL OR (telefono = btrim(telefono) AND char_length(telefono) BETWEEN 1 AND 40 AND telefono ~ '^[[:print:]]+$')),
  CONSTRAINT estadia_email_ck CHECK (email IS NULL OR (email = lower(btrim(email)) AND email LIKE '%_@_%' AND email ~ '^[[:graph:]]+$' AND char_length(email) <= 254)),
  CONSTRAINT estadia_nota_ck CHECK (nota IS NULL OR texto_de_catalogo_valido(nota, 500)),
  CONSTRAINT estadia_documento_ck CHECK (
    (documento_tipo IS NULL) = (documento_numero IS NULL)
    AND (documento_tipo IS NULL OR (
      documento_tipo IN ('DNI', 'PASAPORTE', 'CUIT', 'CUIL', 'CDI')
      AND texto_de_catalogo_valido(documento_numero, 20)
      AND (documento_tipo NOT IN ('CUIT', 'CUIL', 'CDI') OR cuit_valido(documento_numero))
    ))
  ),
  CONSTRAINT estadia_personas_ck CHECK (adultos BETWEEN 1 AND 99 AND menores BETWEEN 0 AND 99),
  CONSTRAINT estadia_importe_ck CHECK (importe_pactado IS NULL OR (importe_pactado >= 0 AND importe_pactado < 1000000000)),
  CONSTRAINT estadia_moneda_ck CHECK (moneda = 'ARS'),
  CONSTRAINT estadia_estado_ck CHECK (estado IN ('CONFIRMADA', 'EN_CASA', 'FINALIZADA', 'CANCELADA', 'NO_SHOW')),
  CONSTRAINT estadia_motivo_ck CHECK (motivo_de_cancelacion IS NULL OR texto_de_catalogo_valido(motivo_de_cancelacion, 200)),
  -- E2: cada estado lleva SUS columnas de quién y cuándo, y los demás no.
  CONSTRAINT estadia_estado_columnas_ck CHECK (
    ((entrada_registrada_por IS NULL) = (entrada_registrada_en IS NULL))
    AND ((salida_registrada_por IS NULL) = (salida_registrada_en IS NULL))
    AND ((cancelada_por IS NULL) = (cancelada_en IS NULL))
    AND ((no_show_por IS NULL) = (no_show_en IS NULL))
    AND CASE estado
      WHEN 'CONFIRMADA' THEN entrada_registrada_en IS NULL AND salida_registrada_en IS NULL AND cancelada_en IS NULL AND no_show_en IS NULL AND motivo_de_cancelacion IS NULL
      WHEN 'EN_CASA'    THEN entrada_registrada_en IS NOT NULL AND salida_registrada_en IS NULL AND cancelada_en IS NULL AND no_show_en IS NULL AND motivo_de_cancelacion IS NULL
      WHEN 'FINALIZADA' THEN entrada_registrada_en IS NOT NULL AND salida_registrada_en IS NOT NULL AND cancelada_en IS NULL AND no_show_en IS NULL AND motivo_de_cancelacion IS NULL
      WHEN 'CANCELADA'  THEN entrada_registrada_en IS NULL AND salida_registrada_en IS NULL AND cancelada_en IS NOT NULL AND no_show_en IS NULL AND motivo_de_cancelacion IS NOT NULL
      WHEN 'NO_SHOW'    THEN entrada_registrada_en IS NULL AND salida_registrada_en IS NULL AND cancelada_en IS NULL AND no_show_en IS NOT NULL AND motivo_de_cancelacion IS NULL
    END
  )
);
CREATE INDEX estadia_por_sucursal_idx ON estadia (empresa_id, sucursal_id, estado, entrada);
CREATE INDEX estadia_por_recurso_idx ON estadia (empresa_id, recurso_id, entrada);

-- ---------------------------------------------------------------------------------------------
-- La ocupación de agenda sirve también a las estadías: exactamente UNA de las dos (bloqueo o estadía)
-- ---------------------------------------------------------------------------------------------
ALTER TABLE ocupacion_de_agenda ALTER COLUMN bloqueo_id DROP NOT NULL;
ALTER TABLE ocupacion_de_agenda ADD COLUMN estadia_id uuid;
ALTER TABLE ocupacion_de_agenda
  ADD CONSTRAINT ocupacion_estadia_fkey FOREIGN KEY (estadia_id, empresa_id, sucursal_id) REFERENCES estadia (id, empresa_id, sucursal_id);
ALTER TABLE ocupacion_de_agenda
  ADD CONSTRAINT ocupacion_de_un_solo_origen_ck CHECK ((bloqueo_id IS NULL) <> (estadia_id IS NULL));
ALTER TABLE ocupacion_de_agenda DROP CONSTRAINT ocupacion_liberacion_ck;
ALTER TABLE ocupacion_de_agenda
  ADD CONSTRAINT ocupacion_liberacion_ck CHECK (
    vigente = (liberada_en IS NULL AND motivo_de_liberacion IS NULL)
    AND (motivo_de_liberacion IS NULL
         OR (bloqueo_id IS NOT NULL AND motivo_de_liberacion = 'BLOQUEO_LEVANTADO')
         OR (estadia_id IS NOT NULL AND motivo_de_liberacion IN ('ESTADIA_CANCELADA', 'NO_SHOW', 'SALIDA_ANTICIPADA', 'ESTADIA_REPROGRAMADA')))
  );
CREATE INDEX ocupacion_por_estadia_idx ON ocupacion_de_agenda (empresa_id, estadia_id) WHERE estadia_id IS NOT NULL;

-- ---------------------------------------------------------------------------------------------
-- Disparadores de la estadía
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION estadia_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.creada_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la estadía la carga la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'estadia_persona_del_contexto';
  END IF;
  IF NEW.estado <> 'CONFIRMADA' THEN
    RAISE EXCEPTION 'una estadía nace confirmada'
      USING ERRCODE = '23514', CONSTRAINT = 'estadia_nace_confirmada';
  END IF;
  RETURN NEW;
END
$$;

-- E2 y E3: transiciones permitidas, lo que cambia en cada una y quién lo hace.
CREATE FUNCTION estadia_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.creada_por IS DISTINCT FROM OLD.creada_por OR NEW.dado_de_alta_en IS DISTINCT FROM OLD.dado_de_alta_en
     OR NEW.moneda IS DISTINCT FROM OLD.moneda OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'la identidad de una estadía no cambia'
      USING ERRCODE = '23514', CONSTRAINT = 'estadia_inmutable';
  END IF;
  IF OLD.estado IN ('FINALIZADA', 'CANCELADA', 'NO_SHOW') THEN
    RAISE EXCEPTION 'una estadía cerrada no cambia'
      USING ERRCODE = '23514', CONSTRAINT = 'estadia_cerrada';
  END IF;
  IF NEW.estado = OLD.estado THEN
    -- Sin cambio de estado: se corrigen datos o se reprograma. Las columnas de cierre no se tocan.
    IF NEW.entrada_registrada_por IS DISTINCT FROM OLD.entrada_registrada_por OR NEW.entrada_registrada_en IS DISTINCT FROM OLD.entrada_registrada_en
       OR NEW.salida_registrada_por IS DISTINCT FROM OLD.salida_registrada_por OR NEW.salida_registrada_en IS DISTINCT FROM OLD.salida_registrada_en
       OR NEW.cancelada_por IS DISTINCT FROM OLD.cancelada_por OR NEW.cancelada_en IS DISTINCT FROM OLD.cancelada_en
       OR NEW.motivo_de_cancelacion IS DISTINCT FROM OLD.motivo_de_cancelacion
       OR NEW.no_show_por IS DISTINCT FROM OLD.no_show_por OR NEW.no_show_en IS DISTINCT FROM OLD.no_show_en THEN
      RAISE EXCEPTION 'el rastro de un cambio de estado no se reescribe'
        USING ERRCODE = '23514', CONSTRAINT = 'estadia_rastro_inmutable';
    END IF;
    IF OLD.estado = 'EN_CASA' AND NEW.entrada IS DISTINCT FROM OLD.entrada THEN
      RAISE EXCEPTION 'la entrada ya registrada no se mueve'
        USING ERRCODE = '23514', CONSTRAINT = 'estadia_entrada_ya_registrada';
    END IF;
  ELSE
    IF NOT ((OLD.estado = 'CONFIRMADA' AND NEW.estado IN ('EN_CASA', 'CANCELADA', 'NO_SHOW')) OR (OLD.estado = 'EN_CASA' AND NEW.estado = 'FINALIZADA')) THEN
      RAISE EXCEPTION 'transición de estado no permitida: % a %', OLD.estado, NEW.estado
        USING ERRCODE = '23514', CONSTRAINT = 'estadia_transicion';
    END IF;
    -- En una transición solo cambia lo suyo (y, al salir antes, la salida): los datos del huésped, la entrada y la habitación se quedan.
    IF NEW.entrada IS DISTINCT FROM OLD.entrada OR NEW.recurso_id IS DISTINCT FROM OLD.recurso_id OR NEW.titular IS DISTINCT FROM OLD.titular
       OR NEW.telefono IS DISTINCT FROM OLD.telefono OR NEW.email IS DISTINCT FROM OLD.email OR NEW.documento_tipo IS DISTINCT FROM OLD.documento_tipo
       OR NEW.documento_numero IS DISTINCT FROM OLD.documento_numero OR NEW.adultos IS DISTINCT FROM OLD.adultos OR NEW.menores IS DISTINCT FROM OLD.menores
       OR NEW.importe_pactado IS DISTINCT FROM OLD.importe_pactado OR NEW.nota IS DISTINCT FROM OLD.nota
       OR (NEW.estado <> 'FINALIZADA' AND NEW.salida IS DISTINCT FROM OLD.salida)
       OR (NEW.estado = 'FINALIZADA' AND NEW.salida > OLD.salida) THEN
      RAISE EXCEPTION 'un cambio de estado no cambia los datos de la estadía'
        USING ERRCODE = '23514', CONSTRAINT = 'estadia_transicion_pura';
    END IF;
    IF (NEW.estado = 'EN_CASA' AND NEW.entrada_registrada_por IS DISTINCT FROM public.app_persona_id())
       OR (NEW.estado = 'FINALIZADA' AND NEW.salida_registrada_por IS DISTINCT FROM public.app_persona_id())
       OR (NEW.estado = 'CANCELADA' AND NEW.cancelada_por IS DISTINCT FROM public.app_persona_id())
       OR (NEW.estado = 'NO_SHOW' AND NEW.no_show_por IS DISTINCT FROM public.app_persona_id()) THEN
      RAISE EXCEPTION 'el cambio de estado lo hace la persona del contexto'
        USING ERRCODE = '23514', CONSTRAINT = 'estadia_persona_del_contexto';
    END IF;
    IF NEW.estado = 'FINALIZADA' AND (NEW.entrada_registrada_por IS DISTINCT FROM OLD.entrada_registrada_por OR NEW.entrada_registrada_en IS DISTINCT FROM OLD.entrada_registrada_en) THEN
      RAISE EXCEPTION 'el rastro de la entrada no se reescribe'
        USING ERRCODE = '23514', CONSTRAINT = 'estadia_rastro_inmutable';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

-- La ocupación de una estadía nace vigente, para una estadía abierta (confirmada o en casa) y sin ser de un bloqueo. Lo de un bloqueo sigue como en 0172.
CREATE OR REPLACE FUNCTION ocupacion_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NOT NEW.vigente THEN
    RAISE EXCEPTION 'una ocupación nace vigente'
      USING ERRCODE = '23514', CONSTRAINT = 'ocupacion_nace_vigente';
  END IF;
  IF NEW.bloqueo_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.bloqueo b
       WHERE b.id = NEW.bloqueo_id AND b.empresa_id = NEW.empresa_id AND b.recurso_id = NEW.recurso_id
         AND lower(NEW.noches) >= b.desde AND upper(NEW.noches) <= b.hasta
    ) THEN
      RAISE EXCEPTION 'la ocupación es de la habitación del bloqueo y de noches dentro del bloqueo'
        USING ERRCODE = '23514', CONSTRAINT = 'ocupacion_del_bloqueo';
    END IF;
  ELSE
    IF NOT EXISTS (
      SELECT 1 FROM public.estadia e
       WHERE e.id = NEW.estadia_id AND e.empresa_id = NEW.empresa_id AND e.estado IN ('CONFIRMADA', 'EN_CASA')
    ) THEN
      RAISE EXCEPTION 'la ocupación es de una estadía abierta'
        USING ERRCODE = '23514', CONSTRAINT = 'ocupacion_de_la_estadia';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION ocupacion_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.recurso_id IS DISTINCT FROM OLD.recurso_id OR NEW.noches IS DISTINCT FROM OLD.noches OR NEW.bloqueo_id IS DISTINCT FROM OLD.bloqueo_id
     OR NEW.estadia_id IS DISTINCT FROM OLD.estadia_id
     OR NEW.creada_en IS DISTINCT FROM OLD.creada_en OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'una ocupación no cambia: se libera'
      USING ERRCODE = '23514', CONSTRAINT = 'ocupacion_inmutable';
  END IF;
  IF NOT OLD.vigente OR NEW.vigente THEN
    RAISE EXCEPTION 'una ocupación pasa una sola vez de vigente a liberada'
      USING ERRCODE = '23514', CONSTRAINT = 'ocupacion_una_sola_liberacion';
  END IF;
  RETURN NEW;
END
$$;

-- El control de las ocupaciones de un bloqueo (0172) no corresponde a las de una estadía.
CREATE OR REPLACE FUNCTION bloqueo_verificar_ocupacion() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_bloqueo uuid;
  v_actual public.bloqueo%ROWTYPE;
  v_efectivas datemultirange;
  v_ocupadas datemultirange;
BEGIN
  IF TG_TABLE_NAME = 'bloqueo' THEN
    v_bloqueo := NEW.id;
  ELSE
    v_bloqueo := NEW.bloqueo_id;
  END IF;
  IF v_bloqueo IS NULL THEN
    RETURN NULL;
  END IF;
  -- Se lee el bloqueo de ahora, no la fila del evento: un disparador diferido recibe la imagen de cuando se encoló (el alta ya no es lo vigente si después se levantó).
  SELECT * INTO v_actual FROM public.bloqueo WHERE id = v_bloqueo AND empresa_id = NEW.empresa_id;
  v_efectivas := datemultirange(daterange(v_actual.desde, COALESCE(v_actual.levantado_desde, v_actual.hasta), '[)'));
  SELECT COALESCE(range_agg(o.noches), '{}'::datemultirange) INTO v_ocupadas
    FROM public.ocupacion_de_agenda o
   WHERE o.bloqueo_id = v_bloqueo AND o.empresa_id = NEW.empresa_id AND o.vigente;
  IF v_ocupadas IS DISTINCT FROM v_efectivas THEN
    RAISE EXCEPTION 'las noches ocupadas de un bloqueo son sus noches efectivas'
      USING ERRCODE = '23514', CONSTRAINT = TG_NAME;
  END IF;
  RETURN NULL;
END
$$;

-- E4 (diferido al COMMIT): las ocupaciones vigentes de una estadía son exactamente sus noches, y la última noche está en su habitación actual. Se verifica desde las DOS tablas.
CREATE FUNCTION estadia_verificar_ocupacion() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_estadia uuid;
  v_actual public.estadia%ROWTYPE;
  v_esperadas datemultirange;
  v_ocupadas datemultirange;
BEGIN
  IF TG_TABLE_NAME = 'estadia' THEN
    v_estadia := NEW.id;
  ELSE
    v_estadia := NEW.estadia_id;
  END IF;
  IF v_estadia IS NULL THEN
    RETURN NULL;
  END IF;
  -- Se lee la estadía de ahora (ver `bloqueo_verificar_ocupacion`).
  SELECT * INTO v_actual FROM public.estadia WHERE id = v_estadia AND empresa_id = NEW.empresa_id;
  IF v_actual.estado IN ('CONFIRMADA', 'EN_CASA', 'FINALIZADA') THEN
    v_esperadas := datemultirange(daterange(v_actual.entrada, v_actual.salida, '[)'));
  ELSE
    v_esperadas := '{}'::datemultirange;
  END IF;
  SELECT COALESCE(range_agg(o.noches), '{}'::datemultirange) INTO v_ocupadas
    FROM public.ocupacion_de_agenda o
   WHERE o.estadia_id = v_estadia AND o.empresa_id = NEW.empresa_id AND o.vigente;
  IF v_ocupadas IS DISTINCT FROM v_esperadas THEN
    RAISE EXCEPTION 'las noches ocupadas de una estadía son sus noches'
      USING ERRCODE = '23514', CONSTRAINT = TG_NAME;
  END IF;
  IF v_actual.estado IN ('CONFIRMADA', 'EN_CASA', 'FINALIZADA') AND NOT EXISTS (
    SELECT 1 FROM public.ocupacion_de_agenda o
     WHERE o.estadia_id = v_estadia AND o.empresa_id = NEW.empresa_id AND o.vigente
       AND o.recurso_id = v_actual.recurso_id AND o.noches @> (v_actual.salida - 1)
  ) THEN
    RAISE EXCEPTION 'la última noche de una estadía es de su habitación actual'
      USING ERRCODE = '23514', CONSTRAINT = TG_NAME;
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER estadia_alta BEFORE INSERT ON estadia FOR EACH ROW EXECUTE FUNCTION estadia_validar_alta();
CREATE TRIGGER estadia_cambio BEFORE UPDATE ON estadia FOR EACH ROW EXECUTE FUNCTION estadia_validar_cambio();
CREATE TRIGGER estadia_version BEFORE UPDATE ON estadia FOR EACH ROW EXECUTE FUNCTION fijar_version_y_fecha();
CREATE TRIGGER estadia_sin_borrado BEFORE DELETE ON estadia FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER estadia_sin_truncate BEFORE TRUNCATE ON estadia FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE CONSTRAINT TRIGGER estadia_con_ocupacion AFTER INSERT OR UPDATE ON estadia
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION estadia_verificar_ocupacion();
CREATE CONSTRAINT TRIGGER ocupacion_con_estadia AFTER INSERT OR UPDATE ON ocupacion_de_agenda
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION estadia_verificar_ocupacion();

-- ---------------------------------------------------------------------------------------------
-- Privilegios: por columna, y nadie recibe DELETE. Solo la aplicación.
-- ---------------------------------------------------------------------------------------------
REVOKE ALL ON estadia FROM PUBLIC;
GRANT SELECT ON estadia TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, recurso_id, entrada, salida, titular, telefono, email, documento_tipo, documento_numero, adultos, menores, importe_pactado, nota, creada_por, dado_de_alta_en)
  ON estadia TO pedernal_app;
GRANT UPDATE (recurso_id, entrada, salida, titular, telefono, email, documento_tipo, documento_numero, adultos, menores, importe_pactado, nota, estado,
              entrada_registrada_por, entrada_registrada_en, salida_registrada_por, salida_registrada_en, cancelada_por, cancelada_en, motivo_de_cancelacion, no_show_por, no_show_en)
  ON estadia TO pedernal_app;
GRANT INSERT (estadia_id) ON ocupacion_de_agenda TO pedernal_app;

-- ---------------------------------------------------------------------------------------------
-- RLS: activa y forzada; una política por comando
-- ---------------------------------------------------------------------------------------------
ALTER TABLE estadia ENABLE ROW LEVEL SECURITY;
ALTER TABLE estadia FORCE ROW LEVEL SECURITY;

CREATE POLICY estadia_app_leer ON estadia FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY estadia_app_alta ON estadia FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY estadia_app_cambiar ON estadia FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
