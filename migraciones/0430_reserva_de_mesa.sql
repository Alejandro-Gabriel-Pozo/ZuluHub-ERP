-- 0430_reserva_de_mesa: la reserva de una mesa del salón en un horario (Turnos; dueño 01/01/2027). La mesa es un recurso por franja (0420) y su horario lo ocupa `ocupacion_de_franja` (0421), así que dos
-- reservas de la misma mesa no se superponen (la exclusión de la base). ADITIVA: ninguna fila cambia; tres CHECK y una función de 0421 se reemplazan por versiones que admiten lo nuevo.
--
--  * `reserva_de_mesa`: nace CONFIRMADA; pasa a SENTADA (con su cuenta del salón), CANCELADA o NO_VINO, y de cualquiera de esas puede volver a CONFIRMADA (deshacer). Sin borrado.
--  * `reserva_de_mesa_estado`: el historial de estados, solo inserción.
--  * Al COMMIT, la reserva, su ocupación vigente y su historial tienen que coincidir.
--  * Ninguna función SECURITY DEFINER; `search_path` fijo. Reversión: `migraciones/reversiones/0430_revertir_reserva_de_mesa.sql`. FRENA (55000) si hay reservas.

DO $$
BEGIN
  IF to_regclass('public.ocupacion_de_franja') IS NULL OR to_regclass('public.recurso_de_agenda') IS NULL OR to_regclass('public.cuenta_consumo') IS NULL
     OR to_regclass('public.servicio_de_turno') IS NULL THEN
    RAISE EXCEPTION '0430 requiere 0028, 0420, 0421 y 0422 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.reserva_de_mesa') IS NOT NULL THEN
    RAISE EXCEPTION 'reserva_de_mesa ya existe' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE TABLE public.reserva_de_mesa (
  id              uuid NOT NULL DEFAULT uuidv7(),      -- lo manda la app: idempotencia del alta
  empresa_id      uuid NOT NULL,
  sucursal_id     uuid NOT NULL,
  recurso_id      uuid NOT NULL,
  inicio          timestamptz NOT NULL,
  fin             timestamptz NOT NULL,
  comensales      smallint,                            -- nulo: «sin cargar» (A-114)
  titular         text NOT NULL,
  telefono        text,
  estado          text NOT NULL DEFAULT 'CONFIRMADA',
  cuenta_id       uuid,
  creado_por      uuid NOT NULL,
  dado_de_alta_en timestamptz NOT NULL,
  creado_en       timestamptz NOT NULL DEFAULT now(),
  actualizado_en  timestamptz NOT NULL DEFAULT now(),
  version         integer NOT NULL DEFAULT 1,
  CONSTRAINT reserva_de_mesa_pkey PRIMARY KEY (id),
  CONSTRAINT reserva_de_mesa_id_empresa_sucursal_uk UNIQUE (id, empresa_id, sucursal_id),
  CONSTRAINT reserva_de_mesa_cuenta_uk UNIQUE (empresa_id, cuenta_id),
  CONSTRAINT reserva_de_mesa_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES public.empresa (id),
  CONSTRAINT reserva_de_mesa_recurso_fkey FOREIGN KEY (recurso_id, empresa_id, sucursal_id) REFERENCES public.recurso (id, empresa_id, sucursal_id),
  CONSTRAINT reserva_de_mesa_cuenta_fkey FOREIGN KEY (cuenta_id, empresa_id) REFERENCES public.cuenta_consumo (id, empresa_id),
  CONSTRAINT reserva_de_mesa_creado_por_fkey FOREIGN KEY (creado_por) REFERENCES public.persona (id),
  CONSTRAINT reserva_de_mesa_tramo_ck CHECK (
    inicio >= timestamptz '2000-01-01 00:00+00' AND fin < timestamptz '2201-01-01 00:00+00' AND fin > inicio
    AND date_trunc('minute', inicio) = inicio AND date_trunc('minute', fin) = fin),
  CONSTRAINT reserva_de_mesa_comensales_ck CHECK (comensales IS NULL OR comensales BETWEEN 1 AND 99),
  CONSTRAINT reserva_de_mesa_titular_ck CHECK (texto_de_catalogo_valido(titular, 120)),
  CONSTRAINT reserva_de_mesa_telefono_ck CHECK (telefono IS NULL OR (telefono = btrim(telefono) AND char_length(telefono) BETWEEN 1 AND 40 AND telefono ~ '^[[:print:]]+$')),
  CONSTRAINT reserva_de_mesa_estado_ck CHECK (estado IN ('CONFIRMADA', 'SENTADA', 'CANCELADA', 'NO_VINO')),
  CONSTRAINT reserva_de_mesa_sentada_ck CHECK ((estado = 'SENTADA') = (cuenta_id IS NOT NULL))
);
CREATE INDEX reserva_de_mesa_por_dia_idx ON public.reserva_de_mesa (empresa_id, sucursal_id, inicio);

CREATE TABLE public.reserva_de_mesa_estado (
  id                 uuid NOT NULL DEFAULT uuidv7(),
  empresa_id         uuid NOT NULL,
  sucursal_id        uuid NOT NULL,
  reserva_de_mesa_id         uuid NOT NULL,
  version_de_reserva integer NOT NULL,
  estado             text NOT NULL,
  motivo             text,
  hecho_por          uuid NOT NULL,
  hecho_en           timestamptz NOT NULL,
  creado_en          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reserva_de_mesa_estado_pkey PRIMARY KEY (id),
  CONSTRAINT reserva_de_mesa_estado_version_uk UNIQUE (empresa_id, reserva_de_mesa_id, version_de_reserva),
  CONSTRAINT reserva_de_mesa_estado_empresa_fkey FOREIGN KEY (empresa_id) REFERENCES public.empresa (id),
  CONSTRAINT reserva_de_mesa_estado_reserva_fkey FOREIGN KEY (reserva_de_mesa_id, empresa_id, sucursal_id) REFERENCES public.reserva_de_mesa (id, empresa_id, sucursal_id),
  CONSTRAINT reserva_de_mesa_estado_persona_fkey FOREIGN KEY (hecho_por) REFERENCES public.persona (id),
  CONSTRAINT reserva_de_mesa_estado_estado_ck CHECK (estado IN ('CONFIRMADA', 'SENTADA', 'CANCELADA', 'NO_VINO')),
  CONSTRAINT reserva_de_mesa_estado_motivo_ck CHECK (motivo IS NULL OR texto_de_catalogo_valido(motivo, 200))
);

ALTER TABLE public.ocupacion_de_franja ADD COLUMN reserva_de_mesa_id uuid;
ALTER TABLE public.ocupacion_de_franja ADD CONSTRAINT ocupacion_de_franja_reserva_de_mesa_fkey
  FOREIGN KEY (reserva_de_mesa_id, empresa_id, sucursal_id) REFERENCES public.reserva_de_mesa (id, empresa_id, sucursal_id);
ALTER TABLE public.ocupacion_de_franja
  DROP CONSTRAINT ocupacion_de_franja_tipo_ck, DROP CONSTRAINT ocupacion_de_franja_dueno_ck, DROP CONSTRAINT ocupacion_de_franja_liberacion_ck;
ALTER TABLE public.ocupacion_de_franja
  ADD CONSTRAINT ocupacion_de_franja_tipo_ck CHECK (tipo IN ('TURNO', 'MESA')),
  ADD CONSTRAINT ocupacion_de_franja_dueno_ck CHECK (num_nonnulls(turno_id, reserva_de_mesa_id) = 1
    AND (tipo = 'TURNO') = (turno_id IS NOT NULL) AND (tipo = 'MESA') = (reserva_de_mesa_id IS NOT NULL)),
  ADD CONSTRAINT ocupacion_de_franja_liberacion_ck CHECK (
    vigente = (liberada_en IS NULL AND motivo_de_liberacion IS NULL)
    AND (motivo_de_liberacion IS NULL OR motivo_de_liberacion IN ('TURNO_CANCELADO', 'TURNO_AUSENTE', 'VENCIDA', 'MESA_CANCELADA', 'MESA_NO_VINO', 'MESA_CAMBIADA', 'MESA_CERRADA'))
    AND (motivo_de_liberacion IS DISTINCT FROM 'VENCIDA' OR coalesce(vence_en <= liberada_en, false)));
CREATE INDEX ocupacion_de_franja_por_mesa_idx ON public.ocupacion_de_franja (empresa_id, reserva_de_mesa_id) WHERE reserva_de_mesa_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.ocupacion_de_franja_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT NEW.vigente THEN
      RAISE EXCEPTION 'una ocupación nace vigente' USING ERRCODE = '23514', CONSTRAINT = 'ocupacion_de_franja_nace_vigente';
    END IF;
  ELSIF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.recurso_id IS DISTINCT FROM OLD.recurso_id OR NEW.tramo IS DISTINCT FROM OLD.tramo OR NEW.tipo IS DISTINCT FROM OLD.tipo
     OR NEW.turno_id IS DISTINCT FROM OLD.turno_id OR NEW.reserva_de_mesa_id IS DISTINCT FROM OLD.reserva_de_mesa_id
     OR NEW.creada_en IS DISTINCT FROM OLD.creada_en OR NEW.creado_en IS DISTINCT FROM OLD.creado_en
     OR NOT OLD.vigente OR NEW.vigente THEN
    RAISE EXCEPTION 'una ocupación no cambia: se libera una vez' USING ERRCODE = '23514', CONSTRAINT = 'ocupacion_de_franja_inmutable';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION public.reserva_de_mesa_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.creado_por IS DISTINCT FROM public.app_persona_id() THEN
      RAISE EXCEPTION 'la reserva la carga la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'reserva_de_mesa_persona_del_contexto';
    END IF;
    IF NEW.estado <> 'CONFIRMADA' THEN
      RAISE EXCEPTION 'una reserva nace confirmada' USING ERRCODE = '23514', CONSTRAINT = 'reserva_de_mesa_nace_confirmada';
    END IF;
  ELSE
    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
       OR NEW.creado_por IS DISTINCT FROM OLD.creado_por OR NEW.dado_de_alta_en IS DISTINCT FROM OLD.dado_de_alta_en OR NEW.creado_en IS DISTINCT FROM OLD.creado_en THEN
      RAISE EXCEPTION 'la identidad de una reserva no cambia' USING ERRCODE = '23514', CONSTRAINT = 'reserva_de_mesa_inmutable';
    END IF;
    IF NEW.estado IS DISTINCT FROM OLD.estado
       AND NOT ((OLD.estado = 'CONFIRMADA' AND NEW.estado IN ('SENTADA', 'CANCELADA', 'NO_VINO')) OR (NEW.estado = 'CONFIRMADA')) THEN
      RAISE EXCEPTION 'ese paso de estado no existe' USING ERRCODE = '23514', CONSTRAINT = 'reserva_de_mesa_paso';
    END IF;
    IF NOT (OLD.estado = 'CONFIRMADA' AND NEW.estado = 'CONFIRMADA')
       AND (NEW.recurso_id IS DISTINCT FROM OLD.recurso_id OR NEW.inicio IS DISTINCT FROM OLD.inicio OR NEW.fin IS DISTINCT FROM OLD.fin
            OR NEW.comensales IS DISTINCT FROM OLD.comensales OR NEW.titular IS DISTINCT FROM OLD.titular OR NEW.telefono IS DISTINCT FROM OLD.telefono) THEN
      RAISE EXCEPTION 'los datos se editan solo estando confirmada' USING ERRCODE = '23514', CONSTRAINT = 'reserva_de_mesa_editar';
    END IF;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.recurso_de_agenda g WHERE g.recurso_id = NEW.recurso_id AND g.empresa_id = NEW.empresa_id
                  AND g.sucursal_id = NEW.sucursal_id AND g.clase = 'MESA') THEN
    RAISE EXCEPTION 'la reserva es de una mesa de la sucursal' USING ERRCODE = '23514', CONSTRAINT = 'reserva_de_mesa_recurso_mesa';
  END IF;
  -- La cuenta es la de esa mesa y esa sucursal.
  IF NEW.cuenta_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.cuenta_id IS DISTINCT FROM OLD.cuenta_id) AND NOT EXISTS (
    SELECT 1 FROM public.cuenta_consumo c JOIN public.recurso_de_agenda g ON g.empresa_id = c.empresa_id AND g.mesa_id = c.ancla_id
     WHERE c.id = NEW.cuenta_id AND c.empresa_id = NEW.empresa_id AND c.sucursal_id = NEW.sucursal_id
       AND c.ancla_tipo = 'salon.mesa' AND g.recurso_id = NEW.recurso_id) THEN
    RAISE EXCEPTION 'la cuenta no es de esa mesa' USING ERRCODE = '23514', CONSTRAINT = 'reserva_de_mesa_cuenta_de_la_mesa';
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION public.reserva_de_mesa_verificar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_id uuid;
  v_actual public.reserva_de_mesa%ROWTYPE;
  v_total integer;
  v_iguales integer;
  v_historial text;
BEGIN
  IF TG_TABLE_NAME = 'reserva_de_mesa' THEN v_id := NEW.id;
  ELSIF TG_TABLE_NAME = 'reserva_de_mesa_estado' THEN v_id := NEW.reserva_de_mesa_id;
  ELSE v_id := NEW.reserva_de_mesa_id;
  END IF;
  IF v_id IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO v_actual FROM public.reserva_de_mesa WHERE id = v_id AND empresa_id = NEW.empresa_id;
  SELECT count(*), count(*) FILTER (WHERE o.recurso_id = v_actual.recurso_id AND o.tramo = tstzrange(v_actual.inicio, v_actual.fin, '[)'))
    INTO v_total, v_iguales
    FROM public.ocupacion_de_franja o WHERE o.reserva_de_mesa_id = v_id AND o.empresa_id = NEW.empresa_id AND o.vigente;
  IF (v_actual.estado = 'CONFIRMADA' AND NOT (v_total = 1 AND v_iguales = 1))
     OR (v_actual.estado = 'SENTADA' AND NOT ((v_total = 1 AND v_iguales = 1) OR (v_total = 0 AND EXISTS (
           SELECT 1 FROM public.ocupacion_de_franja o WHERE o.reserva_de_mesa_id = v_id AND o.empresa_id = NEW.empresa_id AND o.motivo_de_liberacion = 'MESA_CERRADA'))))
     OR (v_actual.estado IN ('CANCELADA', 'NO_VINO') AND v_total <> 0) THEN
    RAISE EXCEPTION 'la reserva y su ocupación no coinciden' USING ERRCODE = '23514', CONSTRAINT = TG_NAME;
  END IF;
  SELECT h.estado INTO v_historial FROM public.reserva_de_mesa_estado h
   WHERE h.reserva_de_mesa_id = v_id AND h.empresa_id = NEW.empresa_id ORDER BY h.version_de_reserva DESC LIMIT 1;
  IF v_historial IS DISTINCT FROM v_actual.estado THEN
    RAISE EXCEPTION 'el historial no dice el estado actual' USING ERRCODE = '23514', CONSTRAINT = TG_NAME;
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER reserva_de_mesa_reglas BEFORE INSERT OR UPDATE ON public.reserva_de_mesa FOR EACH ROW EXECUTE FUNCTION public.reserva_de_mesa_validar();
CREATE TRIGGER reserva_de_mesa_version BEFORE UPDATE ON public.reserva_de_mesa FOR EACH ROW EXECUTE FUNCTION public.fijar_version_y_fecha();
CREATE TRIGGER reserva_de_mesa_sin_borrado BEFORE DELETE ON public.reserva_de_mesa FOR EACH ROW EXECUTE FUNCTION public.sin_borrado();
CREATE TRIGGER reserva_de_mesa_sin_truncate BEFORE TRUNCATE ON public.reserva_de_mesa FOR EACH STATEMENT EXECUTE FUNCTION public.sin_borrado();
CREATE TRIGGER reserva_de_mesa_estado_solo_insercion BEFORE UPDATE OR DELETE ON public.reserva_de_mesa_estado FOR EACH ROW EXECUTE FUNCTION public.solo_insercion();
CREATE TRIGGER reserva_de_mesa_estado_sin_truncate BEFORE TRUNCATE ON public.reserva_de_mesa_estado FOR EACH STATEMENT EXECUTE FUNCTION public.solo_insercion();
CREATE CONSTRAINT TRIGGER reserva_de_mesa_coherente AFTER INSERT OR UPDATE ON public.reserva_de_mesa
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.reserva_de_mesa_verificar();
CREATE CONSTRAINT TRIGGER reserva_de_mesa_estado_coherente AFTER INSERT ON public.reserva_de_mesa_estado
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.reserva_de_mesa_verificar();
CREATE CONSTRAINT TRIGGER ocupacion_de_franja_con_reserva_de_mesa AFTER INSERT OR UPDATE ON public.ocupacion_de_franja
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.reserva_de_mesa_verificar();

REVOKE ALL ON public.reserva_de_mesa, public.reserva_de_mesa_estado FROM PUBLIC;
GRANT SELECT ON public.reserva_de_mesa, public.reserva_de_mesa_estado TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, recurso_id, inicio, fin, comensales, titular, telefono, creado_por, dado_de_alta_en) ON public.reserva_de_mesa TO pedernal_app;
GRANT UPDATE (estado, recurso_id, inicio, fin, comensales, titular, telefono, cuenta_id) ON public.reserva_de_mesa TO pedernal_app;
GRANT INSERT (id, empresa_id, sucursal_id, reserva_de_mesa_id, version_de_reserva, estado, motivo, hecho_por, hecho_en) ON public.reserva_de_mesa_estado TO pedernal_app;
GRANT INSERT (reserva_de_mesa_id) ON public.ocupacion_de_franja TO pedernal_app;

ALTER TABLE public.reserva_de_mesa ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reserva_de_mesa FORCE ROW LEVEL SECURITY;
ALTER TABLE public.reserva_de_mesa_estado ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reserva_de_mesa_estado FORCE ROW LEVEL SECURITY;
CREATE POLICY reserva_de_mesa_app_leer ON public.reserva_de_mesa FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY reserva_de_mesa_app_alta ON public.reserva_de_mesa FOR INSERT TO pedernal_app WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY reserva_de_mesa_app_cambiar ON public.reserva_de_mesa FOR UPDATE TO pedernal_app
  USING (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id)) WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id));
CREATE POLICY reserva_de_mesa_estado_app_leer ON public.reserva_de_mesa_estado FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY reserva_de_mesa_estado_app_alta ON public.reserva_de_mesa_estado FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND hecho_por = (SELECT app_persona_id()));
