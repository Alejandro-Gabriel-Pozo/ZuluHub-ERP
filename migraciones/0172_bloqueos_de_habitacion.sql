-- 0172_bloqueos_de_habitacion: los BLOQUEOS de una habitación (una habitación fuera de venta por noches, con su motivo) y la OCUPACIÓN DE AGENDA que impide que dos cosas ocupen la misma
-- habitación la misma noche (Reservas; especificación B.4 y B.5 del repositorio de documentos, G.4; decisión del dueño del 12/12/2026: un solo tipo de bloqueo con motivo obligatorio,
-- «levantar» desde hoy, permisos `bloqueos.crear` y `bloqueos.levantar`).
-- Es ADITIVA: dos tablas nuevas y la extensión `btree_gist` (si no estaba); ninguna columna en tablas existentes y ninguna función existente se reemplaza.
--
-- Reglas de esta migración (las mismas de 0001 a 0171):
--  * Su reversión es un script aparte, revisado y DESTRUCTIVO si hay datos: `migraciones/reversiones/0172_revertir_bloqueos_de_habitacion.sql`. El ejecutor no la aplica y frena si
--    alguna tabla tiene filas. No quita la extensión `btree_gist` (otra tabla puede usarla).
--  * Ninguna función SECURITY DEFINER. Toda función fija `search_path = pg_catalog, public, pg_temp` y califica sus tablas con `public.`.
--  * Nadie recibe DELETE ni TRUNCATE; los disparadores los frenan aun al dueño de la base. Un bloqueo se levanta (con fecha, quién y cuándo): no se borra. INSERT y UPDATE por columna.
--    RLS activa y FORZADA; una política por comando, ninguna `FOR ALL`. Solo la aplicación recibe privilegios (plataforma, grupo, trabajos, público: nada).
--  * Toda única de una tabla con `empresa_id` lo incluye y toda clave foránea entre tablas de empresa es COMPUESTA: un bloqueo de otra empresa o de otra sucursal no se puede cargar.
--  * La persona que bloquea o levanta es la del contexto firmado (`app_persona_id()`), nunca la que mande el navegador. La auditoría la escribe el caso de uso en la misma transacción.
--  * El motivo se valida con la LISTA DE PERMITIDOS de 0025 (`texto_de_catalogo_valido`), no con una lista de prohibidos.
--  * DEPENDE de 0001, 0005, 0007, 0025 y 0168 (`recurso`); se comprueba al empezar.
--
-- Decisiones de diseño (probadas por `test/integracion/reservas-bloqueos-migracion.test.ts`):
--  B1. `ocupacion_de_agenda_sin_superposicion`: dos ocupaciones VIGENTES de la misma habitación nunca se superponen, aunque las pidan dos personas a la vez (la segunda espera a la primera y
--      recibe 23P01). Es la invariante de integridad que nunca es configurable: la base la impone, no el caso de uso leyendo. Las estadías de los tramos siguientes entran por esta misma tabla.
--  B2. Las noches son un `daterange` `[desde, hasta)`: la noche del día `hasta` NO se ocupa (es el día de salida). Acotado entre 2000 y 2200, sin vacío ni extremos abiertos.
--  B3. Una ocupación nace vigente y pasa UNA sola vez a liberada (`vigente = false`, quién no hace falta: lo dice el bloqueo, cuándo y por qué motivo); nada más cambia nunca.
--  B4. Un bloqueo es de UNA habitación, `desde` < `hasta` (hasta 366 noches), con motivo de 1 a 200 caracteres. No se carga una noche anterior a hoy: lo valida el caso de uso (el día civil de
--      Argentina del pedido; la base no lee el reloj).
--  B5. «Levantar» fija `levantado_desde` = el mayor entre hoy y `desde` (lo calcula el caso de uso): las noches ya pasadas quedan bloqueadas. Es una sola vez (`bloqueo_ya_levantado`);
--      levantar de nuevo no cambia nada (lo resuelve el caso de uso por estado).
--  B6. `bloqueo_con_ocupacion` y `ocupacion_con_bloqueo` (diferidos al COMMIT, uno por tabla): las ocupaciones vigentes de un bloqueo son exactamente sus noches efectivas `[desde, levantado_desde o hasta)`. Levantar libera la ocupación
--      entera y, si ya habían pasado noches, crea otra con esas noches pasadas, en la misma transacción.

DO $$
BEGIN
  IF to_regclass('public.empresa') IS NULL OR to_regclass('public.sucursal') IS NULL OR to_regclass('public.persona') IS NULL
     OR to_regclass('public.recurso') IS NULL
     OR to_regprocedure('public.fijar_version_y_fecha()') IS NULL OR to_regprocedure('public.solo_insercion()') IS NULL
     OR to_regprocedure('public.sin_borrado()') IS NULL OR to_regprocedure('public.empresa_operable(uuid)') IS NULL
     OR to_regprocedure('public.app_persona_id()') IS NULL OR to_regprocedure('public.app_empresa_id()') IS NULL
     OR to_regprocedure('public.texto_de_catalogo_valido(text, integer)') IS NULL THEN
    RAISE EXCEPTION 'los bloqueos requieren 0001, 0005, 0007, 0025 y 0168 aplicadas antes (habitación, funciones de contexto, de borrado y de texto)'
      USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.bloqueo') IS NOT NULL OR to_regclass('public.ocupacion_de_agenda') IS NOT NULL THEN
    RAISE EXCEPTION 'los bloqueos nacen en 0172: alguna de sus tablas ya existe (alguien la creó a mano); hay que revisarla antes de migrar'
      USING ERRCODE = '55000';
  END IF;
END
$$;

-- B1: la exclusión de rangos compara la habitación (un uuid) por igualdad junto con el rango: eso lo da `btree_gist`.
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;

-- ---------------------------------------------------------------------------------------------
-- El bloqueo
-- ---------------------------------------------------------------------------------------------
CREATE TABLE bloqueo (
  id              uuid NOT NULL DEFAULT gen_random_uuid(),   -- lo manda la app: es la idempotencia del alta
  empresa_id      uuid NOT NULL,
  sucursal_id     uuid NOT NULL,
  recurso_id      uuid NOT NULL,
  desde           date NOT NULL,                              -- la primera noche bloqueada
  hasta           date NOT NULL,                              -- el primer día libre otra vez (la noche de ese día NO se bloquea)
  motivo          text NOT NULL,
  creado_por      uuid NOT NULL,
  dado_de_alta_en timestamptz NOT NULL,                       -- el `ahora` de la aplicación, no now()
  levantado_desde date,                                       -- B5: desde esta noche vuelve a estar libre
  levantado_por   uuid,
  levantado_en    timestamptz,
  creado_en       timestamptz NOT NULL DEFAULT now(),
  actualizado_en  timestamptz NOT NULL DEFAULT now(),
  version         integer NOT NULL DEFAULT 1,
  CONSTRAINT bloqueo_pkey PRIMARY KEY (id),
  CONSTRAINT bloqueo_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT bloqueo_id_empresa_sucursal_uk UNIQUE (id, empresa_id, sucursal_id),
  CONSTRAINT bloqueo_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT bloqueo_recurso_fkey FOREIGN KEY (recurso_id, empresa_id, sucursal_id) REFERENCES recurso (id, empresa_id, sucursal_id),
  CONSTRAINT bloqueo_creado_por_fkey FOREIGN KEY (creado_por) REFERENCES persona (id),
  CONSTRAINT bloqueo_levantado_por_fkey FOREIGN KEY (levantado_por) REFERENCES persona (id),
  CONSTRAINT bloqueo_fechas_ck CHECK (
    desde BETWEEN date '2000-01-01' AND date '2200-12-31'
    AND hasta > desde AND hasta <= desde + 366
  ),
  CONSTRAINT bloqueo_motivo_ck CHECK (texto_de_catalogo_valido(motivo, 200)),
  CONSTRAINT bloqueo_levantado_ck CHECK (
    (levantado_desde IS NULL) = (levantado_por IS NULL)
    AND (levantado_desde IS NULL) = (levantado_en IS NULL)
    AND (levantado_desde IS NULL OR (levantado_desde >= desde AND levantado_desde < hasta))
  )
);
CREATE INDEX bloqueo_por_recurso_idx ON bloqueo (empresa_id, sucursal_id, recurso_id, desde);

-- ---------------------------------------------------------------------------------------------
-- La ocupación de agenda (B1 a B3): hoy solo la escriben los bloqueos; las estadías se suman en su tramo
-- ---------------------------------------------------------------------------------------------
CREATE TABLE ocupacion_de_agenda (
  id                   uuid NOT NULL DEFAULT gen_random_uuid(),
  empresa_id           uuid NOT NULL,
  sucursal_id          uuid NOT NULL,
  recurso_id           uuid NOT NULL,
  noches               daterange NOT NULL,
  bloqueo_id           uuid NOT NULL,
  vigente              boolean NOT NULL DEFAULT true,
  liberada_en          timestamptz,
  motivo_de_liberacion text,
  creada_en            timestamptz NOT NULL,                 -- el `ahora` de la aplicación
  creado_en            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ocupacion_de_agenda_pkey PRIMARY KEY (id),
  CONSTRAINT ocupacion_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT ocupacion_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES empresa (id),
  CONSTRAINT ocupacion_recurso_fkey FOREIGN KEY (recurso_id, empresa_id, sucursal_id) REFERENCES recurso (id, empresa_id, sucursal_id),
  CONSTRAINT ocupacion_bloqueo_fkey FOREIGN KEY (bloqueo_id, empresa_id, sucursal_id) REFERENCES bloqueo (id, empresa_id, sucursal_id),
  CONSTRAINT ocupacion_noches_ck CHECK (
    NOT isempty(noches) AND lower_inc(noches) AND NOT upper_inc(noches)
    AND NOT lower_inf(noches) AND NOT upper_inf(noches)
    AND lower(noches) >= date '2000-01-01' AND upper(noches) <= date '2201-01-01'
  ),
  CONSTRAINT ocupacion_liberacion_ck CHECK (
    vigente = (liberada_en IS NULL AND motivo_de_liberacion IS NULL)
    AND (motivo_de_liberacion IS NULL OR motivo_de_liberacion IN ('BLOQUEO_LEVANTADO'))
  ),
  CONSTRAINT ocupacion_de_agenda_sin_superposicion EXCLUDE USING gist (
    empresa_id WITH =, recurso_id WITH =, noches WITH &&
  ) WHERE (vigente)
);
CREATE INDEX ocupacion_por_bloqueo_idx ON ocupacion_de_agenda (empresa_id, bloqueo_id);

-- ---------------------------------------------------------------------------------------------
-- Disparadores
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION bloqueo_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.creado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el bloqueo lo carga la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'bloqueo_persona_del_contexto';
  END IF;
  IF NEW.levantado_desde IS NOT NULL THEN
    RAISE EXCEPTION 'un bloqueo nace sin levantar'
      USING ERRCODE = '23514', CONSTRAINT = 'bloqueo_nace_vigente';
  END IF;
  RETURN NEW;
END
$$;

-- B5: del bloqueo solo cambia, UNA vez, el levantamiento (y lo hace la persona del contexto).
CREATE FUNCTION bloqueo_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.recurso_id IS DISTINCT FROM OLD.recurso_id OR NEW.desde IS DISTINCT FROM OLD.desde OR NEW.hasta IS DISTINCT FROM OLD.hasta
     OR NEW.motivo IS DISTINCT FROM OLD.motivo OR NEW.creado_por IS DISTINCT FROM OLD.creado_por
     OR NEW.dado_de_alta_en IS DISTINCT FROM OLD.dado_de_alta_en OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
    RAISE EXCEPTION 'un bloqueo no cambia: se levanta'
      USING ERRCODE = '23514', CONSTRAINT = 'bloqueo_inmutable';
  END IF;
  IF OLD.levantado_desde IS NOT NULL THEN
    RAISE EXCEPTION 'el bloqueo ya está levantado'
      USING ERRCODE = '23514', CONSTRAINT = 'bloqueo_ya_levantado';
  END IF;
  IF NEW.levantado_desde IS NULL OR NEW.levantado_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'el bloqueo lo levanta la persona del contexto'
      USING ERRCODE = '23514', CONSTRAINT = 'bloqueo_persona_del_contexto';
  END IF;
  RETURN NEW;
END
$$;

-- B3: la ocupación nace vigente y de su bloqueo: la misma habitación y noches dentro de las del bloqueo.
CREATE FUNCTION ocupacion_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NOT NEW.vigente THEN
    RAISE EXCEPTION 'una ocupación nace vigente'
      USING ERRCODE = '23514', CONSTRAINT = 'ocupacion_nace_vigente';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.bloqueo b
     WHERE b.id = NEW.bloqueo_id AND b.empresa_id = NEW.empresa_id AND b.recurso_id = NEW.recurso_id
       AND lower(NEW.noches) >= b.desde AND upper(NEW.noches) <= b.hasta
  ) THEN
    RAISE EXCEPTION 'la ocupación es de la habitación del bloqueo y de noches dentro del bloqueo'
      USING ERRCODE = '23514', CONSTRAINT = 'ocupacion_del_bloqueo';
  END IF;
  RETURN NEW;
END
$$;

-- B3: de la ocupación cambia, una vez, de vigente a liberada.
CREATE FUNCTION ocupacion_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.recurso_id IS DISTINCT FROM OLD.recurso_id OR NEW.noches IS DISTINCT FROM OLD.noches OR NEW.bloqueo_id IS DISTINCT FROM OLD.bloqueo_id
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

-- B6 (diferido al COMMIT): las ocupaciones vigentes de un bloqueo son exactamente sus noches efectivas. Se verifica desde las DOS tablas (defensa en profundidad): quien libera o inserta una
-- ocupación sin tocar el bloqueo, aunque tenga el permiso de columna, no puede dejar la habitación libre con el bloqueo vigente. Lleva el nombre del disparador que lo detecta.
CREATE FUNCTION bloqueo_verificar_ocupacion() RETURNS trigger LANGUAGE plpgsql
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

CREATE TRIGGER bloqueo_alta BEFORE INSERT ON bloqueo FOR EACH ROW EXECUTE FUNCTION bloqueo_validar_alta();
CREATE TRIGGER bloqueo_cambio BEFORE UPDATE ON bloqueo FOR EACH ROW EXECUTE FUNCTION bloqueo_validar_cambio();
CREATE TRIGGER bloqueo_version BEFORE UPDATE ON bloqueo FOR EACH ROW EXECUTE FUNCTION fijar_version_y_fecha();
CREATE TRIGGER bloqueo_sin_borrado BEFORE DELETE ON bloqueo FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER bloqueo_sin_truncate BEFORE TRUNCATE ON bloqueo FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();
CREATE CONSTRAINT TRIGGER bloqueo_con_ocupacion AFTER INSERT OR UPDATE ON bloqueo
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION bloqueo_verificar_ocupacion();

CREATE CONSTRAINT TRIGGER ocupacion_con_bloqueo AFTER INSERT OR UPDATE ON ocupacion_de_agenda
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION bloqueo_verificar_ocupacion();
CREATE TRIGGER ocupacion_alta BEFORE INSERT ON ocupacion_de_agenda FOR EACH ROW EXECUTE FUNCTION ocupacion_validar_alta();
CREATE TRIGGER ocupacion_cambio BEFORE UPDATE ON ocupacion_de_agenda FOR EACH ROW EXECUTE FUNCTION ocupacion_validar_cambio();
CREATE TRIGGER ocupacion_sin_borrado BEFORE DELETE ON ocupacion_de_agenda FOR EACH ROW EXECUTE FUNCTION sin_borrado();
CREATE TRIGGER ocupacion_sin_truncate BEFORE TRUNCATE ON ocupacion_de_agenda FOR EACH STATEMENT EXECUTE FUNCTION sin_borrado();

-- ---------------------------------------------------------------------------------------------
-- Privilegios: por columna, y nadie recibe DELETE. Solo la aplicación.
-- ---------------------------------------------------------------------------------------------
REVOKE ALL ON bloqueo, ocupacion_de_agenda FROM PUBLIC;
GRANT SELECT ON bloqueo, ocupacion_de_agenda TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, recurso_id, desde, hasta, motivo, creado_por, dado_de_alta_en) ON bloqueo TO pedernal_app;
GRANT UPDATE (levantado_desde, levantado_por, levantado_en) ON bloqueo TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, recurso_id, noches, bloqueo_id, creada_en) ON ocupacion_de_agenda TO pedernal_app;
GRANT UPDATE (vigente, liberada_en, motivo_de_liberacion) ON ocupacion_de_agenda TO pedernal_app;

-- ---------------------------------------------------------------------------------------------
-- RLS: activa y forzada; una política por comando
-- ---------------------------------------------------------------------------------------------
ALTER TABLE bloqueo ENABLE ROW LEVEL SECURITY;
ALTER TABLE bloqueo FORCE ROW LEVEL SECURITY;
ALTER TABLE ocupacion_de_agenda ENABLE ROW LEVEL SECURITY;
ALTER TABLE ocupacion_de_agenda FORCE ROW LEVEL SECURITY;

CREATE POLICY bloqueo_app_leer ON bloqueo FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY bloqueo_app_alta ON bloqueo FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY bloqueo_app_cambiar ON bloqueo FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));

CREATE POLICY ocupacion_app_leer ON ocupacion_de_agenda FOR SELECT TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY ocupacion_app_alta ON ocupacion_de_agenda FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY ocupacion_app_cambiar ON ocupacion_de_agenda FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id))
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
