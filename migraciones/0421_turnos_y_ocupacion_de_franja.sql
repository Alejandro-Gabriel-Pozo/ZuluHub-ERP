-- 0421_turnos_y_ocupacion_de_franja: el TURNO (un recurso por franja reservado de un instante a otro) y la OCUPACIÓN DE FRANJA, que impide que dos cosas ocupen el mismo recurso a la misma hora
-- (Turnos; dueño 01/01/2027). ADITIVA: dos tablas nuevas; ninguna fila ni tabla existente cambia.
--
--  * `ocupacion_de_franja` es de recursos FRANJA. Las noches de las habitaciones siguen en `ocupacion_de_agenda` (0172), sin cambios.
--  * F1. Dos ocupaciones VIGENTES del mismo recurso nunca se superponen, aunque las pidan dos personas a la vez (la segunda espera y recibe 23P01). El tramo es `[)`: lo que empieza cuando otro termina, entra.
--  * F2. Cada fila tiene UN dueño (hoy `turno_id`; Mesas, Evento, Abono y la ausencia suman su columna y su `tipo`). Nace vigente y pasa UNA vez a liberada.
--  * F3. `vence_en` (opcional): una retenida vencida se libera en la misma transacción antes de insertar (la exclusión no puede usar la hora actual); quien lee la trata como libre.
--  * F4 (diferido al COMMIT): un turno no cancelado tiene exactamente UNA ocupación vigente, con su recurso y su tramo (salvo que fuera una retenida y haya vencido); uno cancelado, ninguna.
--  * La hora es un instante (timestamptz), minutos enteros, y la calcula la aplicación desde la hora de Argentina.
--  * Nadie recibe DELETE. Ninguna función SECURITY DEFINER; `search_path` fijo. RLS activa y forzada. Reversión: `migraciones/reversiones/0421_revertir_turnos.sql`. FRENA (55000) si hay algún turno u ocupación.

DO $$
BEGIN
  IF to_regclass('public.recurso_de_agenda') IS NULL OR to_regprocedure('public.app_persona_id()') IS NULL THEN
    RAISE EXCEPTION '0421 requiere 0420 aplicada antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.turno') IS NOT NULL OR to_regclass('public.ocupacion_de_franja') IS NOT NULL THEN
    RAISE EXCEPTION 'las tablas de 0421 ya existen: hay que revisarlas antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE public.turno (
  id              uuid NOT NULL DEFAULT uuidv7(),          -- lo manda la app: es la idempotencia del alta
  empresa_id      uuid NOT NULL,
  sucursal_id     uuid NOT NULL,
  recurso_id      uuid NOT NULL,
  inicio          timestamptz NOT NULL,
  fin             timestamptz NOT NULL,
  cliente         text NOT NULL,
  telefono        text,
  estado          text NOT NULL DEFAULT 'RESERVADO',
  creado_por      uuid NOT NULL,
  dado_de_alta_en timestamptz NOT NULL,                    -- el `ahora` de la aplicación
  cancelado_por   uuid,
  cancelado_en    timestamptz,
  motivo_de_cancelacion text,                              -- opcional
  creado_en       timestamptz NOT NULL DEFAULT now(),
  actualizado_en  timestamptz NOT NULL DEFAULT now(),
  version         integer NOT NULL DEFAULT 1,
  CONSTRAINT turno_pkey PRIMARY KEY (id),
  CONSTRAINT turno_id_empresa_uk UNIQUE (id, empresa_id),
  CONSTRAINT turno_id_empresa_sucursal_uk UNIQUE (id, empresa_id, sucursal_id),
  CONSTRAINT turno_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES public.empresa (id),
  CONSTRAINT turno_recurso_fkey FOREIGN KEY (recurso_id, empresa_id, sucursal_id) REFERENCES public.recurso (id, empresa_id, sucursal_id),
  CONSTRAINT turno_creado_por_fkey FOREIGN KEY (creado_por) REFERENCES public.persona (id),
  CONSTRAINT turno_cancelado_por_fkey FOREIGN KEY (cancelado_por) REFERENCES public.persona (id),
  CONSTRAINT turno_tramo_ck CHECK (
    inicio >= timestamptz '2000-01-01 00:00+00' AND fin < timestamptz '2201-01-01 00:00+00'
    AND fin > inicio AND fin - inicio <= interval '24 hours'
    AND date_trunc('minute', inicio) = inicio AND date_trunc('minute', fin) = fin
  ),
  CONSTRAINT turno_cliente_ck CHECK (texto_de_catalogo_valido(cliente, 120)),
  CONSTRAINT turno_telefono_ck CHECK (telefono IS NULL OR (telefono = btrim(telefono) AND char_length(telefono) BETWEEN 1 AND 40 AND telefono ~ '^[[:print:]]+$')),
  CONSTRAINT turno_estado_ck CHECK (estado IN ('RESERVADO', 'CANCELADO')),
  CONSTRAINT turno_cancelado_ck CHECK (
    (estado = 'CANCELADO') = (cancelado_por IS NOT NULL) AND (cancelado_por IS NULL) = (cancelado_en IS NULL)
    AND (motivo_de_cancelacion IS NULL OR estado = 'CANCELADO')
  ),
  CONSTRAINT turno_motivo_ck CHECK (motivo_de_cancelacion IS NULL OR texto_de_catalogo_valido(motivo_de_cancelacion, 200))
);
CREATE INDEX turno_por_recurso_idx ON public.turno (empresa_id, sucursal_id, recurso_id, inicio);

CREATE TABLE public.ocupacion_de_franja (
  id                   uuid NOT NULL DEFAULT uuidv7(),
  empresa_id           uuid NOT NULL,
  sucursal_id          uuid NOT NULL,
  recurso_id           uuid NOT NULL,
  tramo                tstzrange NOT NULL,
  tipo                 text NOT NULL,
  turno_id             uuid,
  vence_en             timestamptz,                           -- F3
  vigente              boolean NOT NULL DEFAULT true,
  liberada_en          timestamptz,
  motivo_de_liberacion text,
  creada_en            timestamptz NOT NULL,                  -- el `ahora` de la aplicación
  creado_en            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ocupacion_de_franja_pkey PRIMARY KEY (id),
  CONSTRAINT ocupacion_de_franja_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES public.empresa (id),
  CONSTRAINT ocupacion_de_franja_recurso_fkey FOREIGN KEY (recurso_id, empresa_id, sucursal_id) REFERENCES public.recurso (id, empresa_id, sucursal_id),
  CONSTRAINT ocupacion_de_franja_turno_fkey FOREIGN KEY (turno_id, empresa_id, sucursal_id) REFERENCES public.turno (id, empresa_id, sucursal_id),
  CONSTRAINT ocupacion_de_franja_tramo_ck CHECK (
    NOT isempty(tramo) AND lower_inc(tramo) AND NOT upper_inc(tramo) AND NOT lower_inf(tramo) AND NOT upper_inf(tramo)
  ),
  -- F2: exactamente un dueño. Quien suma un tipo amplía estas dos.
  CONSTRAINT ocupacion_de_franja_tipo_ck CHECK (tipo IN ('TURNO')),
  CONSTRAINT ocupacion_de_franja_dueno_ck CHECK (num_nonnulls(turno_id) = 1 AND (tipo = 'TURNO') = (turno_id IS NOT NULL)),
  CONSTRAINT ocupacion_de_franja_liberacion_ck CHECK (
    vigente = (liberada_en IS NULL AND motivo_de_liberacion IS NULL)
    AND (motivo_de_liberacion IS NULL OR motivo_de_liberacion IN ('TURNO_CANCELADO', 'VENCIDA'))
    AND (motivo_de_liberacion IS DISTINCT FROM 'VENCIDA' OR coalesce(vence_en <= liberada_en, false))
  ),
  CONSTRAINT ocupacion_de_franja_sin_superposicion EXCLUDE USING gist (
    empresa_id WITH =, recurso_id WITH =, tramo WITH &&
  ) WHERE (vigente)
);
CREATE INDEX ocupacion_de_franja_por_turno_idx ON public.ocupacion_de_franja (empresa_id, turno_id) WHERE turno_id IS NOT NULL;

CREATE FUNCTION public.recurso_exige_franja() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.recurso r WHERE r.id = NEW.recurso_id AND r.empresa_id = NEW.empresa_id AND r.modelo = 'FRANJA') THEN
    RAISE EXCEPTION 'esto es de un recurso por franja, no de una habitación'
      USING ERRCODE = '23514', CONSTRAINT = 'recurso_solo_por_franja';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION public.turno_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.creado_por IS DISTINCT FROM public.app_persona_id() THEN
      RAISE EXCEPTION 'el turno lo carga la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'turno_persona_del_contexto';
    END IF;
    IF NEW.estado <> 'RESERVADO' THEN
      RAISE EXCEPTION 'un turno nace reservado' USING ERRCODE = '23514', CONSTRAINT = 'turno_nace_reservado';
    END IF;
  ELSE
    IF OLD.estado <> 'RESERVADO' OR NEW.estado <> 'CANCELADO' OR NEW.cancelado_por IS DISTINCT FROM public.app_persona_id()
       OR NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
       OR NEW.recurso_id IS DISTINCT FROM OLD.recurso_id OR NEW.inicio IS DISTINCT FROM OLD.inicio OR NEW.fin IS DISTINCT FROM OLD.fin
       OR NEW.cliente IS DISTINCT FROM OLD.cliente OR NEW.telefono IS DISTINCT FROM OLD.telefono OR NEW.creado_por IS DISTINCT FROM OLD.creado_por
       OR NEW.dado_de_alta_en IS DISTINCT FROM OLD.dado_de_alta_en OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
      RAISE EXCEPTION 'de un turno solo cambia que se cancela, una vez' USING ERRCODE = '23514', CONSTRAINT = 'turno_inmutable';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION public.ocupacion_de_franja_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT NEW.vigente THEN
      RAISE EXCEPTION 'una ocupación nace vigente' USING ERRCODE = '23514', CONSTRAINT = 'ocupacion_de_franja_nace_vigente';
    END IF;
  ELSIF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.recurso_id IS DISTINCT FROM OLD.recurso_id OR NEW.tramo IS DISTINCT FROM OLD.tramo OR NEW.tipo IS DISTINCT FROM OLD.tipo
     OR NEW.turno_id IS DISTINCT FROM OLD.turno_id OR NEW.creada_en IS DISTINCT FROM OLD.creada_en OR NEW.creado_en IS DISTINCT FROM OLD.creado_en
     OR NOT OLD.vigente OR NEW.vigente THEN
    RAISE EXCEPTION 'una ocupación no cambia: se libera una vez' USING ERRCODE = '23514', CONSTRAINT = 'ocupacion_de_franja_inmutable';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION public.turno_verificar_ocupacion() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_turno uuid;
  v_actual public.turno%ROWTYPE;
  v_total integer;
  v_iguales integer;
BEGIN
  IF TG_TABLE_NAME = 'turno' THEN
    v_turno := NEW.id;
  ELSE
    v_turno := NEW.turno_id;
  END IF;
  IF v_turno IS NULL THEN
    RETURN NULL;
  END IF;
  -- Se lee lo de ahora, no la fila del evento (disparador diferido).
  SELECT * INTO v_actual FROM public.turno WHERE id = v_turno AND empresa_id = NEW.empresa_id;
  SELECT count(*), count(*) FILTER (WHERE o.recurso_id = v_actual.recurso_id AND o.tramo = tstzrange(v_actual.inicio, v_actual.fin, '[)'))
    INTO v_total, v_iguales
    FROM public.ocupacion_de_franja o WHERE o.turno_id = v_turno AND o.empresa_id = NEW.empresa_id AND o.vigente;
  -- Una retenida que venció ya no ocupa: es la única forma de que uno sin cancelar quede sin su tramo.
  IF v_actual.estado <> 'CANCELADO' AND v_total = 0 AND EXISTS (
    SELECT 1 FROM public.ocupacion_de_franja o WHERE o.turno_id = v_turno AND o.empresa_id = NEW.empresa_id AND o.motivo_de_liberacion = 'VENCIDA'
  ) THEN
    RETURN NULL;
  END IF;
  IF (v_actual.estado = 'CANCELADO' AND v_total <> 0) OR (v_actual.estado <> 'CANCELADO' AND (v_total <> 1 OR v_iguales <> 1)) THEN
    RAISE EXCEPTION 'un turno ocupa exactamente su tramo, y uno cancelado no ocupa nada' USING ERRCODE = '23514', CONSTRAINT = TG_NAME;
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER turno_reglas BEFORE INSERT OR UPDATE ON public.turno FOR EACH ROW EXECUTE FUNCTION public.turno_validar();
CREATE TRIGGER turno_solo_franja BEFORE INSERT ON public.turno FOR EACH ROW EXECUTE FUNCTION public.recurso_exige_franja();
CREATE TRIGGER turno_version BEFORE UPDATE ON public.turno FOR EACH ROW EXECUTE FUNCTION public.fijar_version_y_fecha();
CREATE TRIGGER turno_sin_borrado BEFORE DELETE ON public.turno FOR EACH ROW EXECUTE FUNCTION public.sin_borrado();
CREATE TRIGGER turno_sin_truncate BEFORE TRUNCATE ON public.turno FOR EACH STATEMENT EXECUTE FUNCTION public.sin_borrado();
CREATE CONSTRAINT TRIGGER turno_con_ocupacion AFTER INSERT OR UPDATE ON public.turno
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.turno_verificar_ocupacion();
CREATE TRIGGER ocupacion_de_franja_reglas BEFORE INSERT OR UPDATE ON public.ocupacion_de_franja FOR EACH ROW EXECUTE FUNCTION public.ocupacion_de_franja_validar();
CREATE TRIGGER ocupacion_de_franja_solo_franja BEFORE INSERT ON public.ocupacion_de_franja FOR EACH ROW EXECUTE FUNCTION public.recurso_exige_franja();
CREATE TRIGGER ocupacion_de_franja_sin_borrado BEFORE DELETE ON public.ocupacion_de_franja FOR EACH ROW EXECUTE FUNCTION public.sin_borrado();
CREATE TRIGGER ocupacion_de_franja_sin_truncate BEFORE TRUNCATE ON public.ocupacion_de_franja FOR EACH STATEMENT EXECUTE FUNCTION public.sin_borrado();
CREATE CONSTRAINT TRIGGER ocupacion_de_franja_con_turno AFTER INSERT OR UPDATE ON public.ocupacion_de_franja
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.turno_verificar_ocupacion();

REVOKE ALL ON public.turno, public.ocupacion_de_franja FROM PUBLIC;
GRANT SELECT ON public.turno, public.ocupacion_de_franja TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, recurso_id, inicio, fin, cliente, telefono, creado_por, dado_de_alta_en) ON public.turno TO pedernal_app;
GRANT UPDATE (estado, cancelado_por, cancelado_en, motivo_de_cancelacion) ON public.turno TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, recurso_id, tramo, tipo, turno_id, vence_en, creada_en) ON public.ocupacion_de_franja TO pedernal_app;
GRANT UPDATE (vigente, liberada_en, motivo_de_liberacion) ON public.ocupacion_de_franja TO pedernal_app;

ALTER TABLE public.turno ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.turno FORCE ROW LEVEL SECURITY;
ALTER TABLE public.ocupacion_de_franja ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ocupacion_de_franja FORCE ROW LEVEL SECURITY;
CREATE POLICY turno_app_leer ON public.turno FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY turno_app_alta ON public.turno FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY turno_app_cambiar ON public.turno FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id)) WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY ocupacion_de_franja_app_leer ON public.ocupacion_de_franja FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY ocupacion_de_franja_app_alta ON public.ocupacion_de_franja FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY ocupacion_de_franja_app_cambiar ON public.ocupacion_de_franja FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id)) WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
