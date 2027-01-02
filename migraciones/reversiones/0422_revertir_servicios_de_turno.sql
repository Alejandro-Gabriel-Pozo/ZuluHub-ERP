-- Reversión de 0422. FRENA (55000) si hay algún servicio, asignación o turno. Se corre en UNA sola transacción, con el dueño de la base (evade RLS). Repetirla ya revertida avisa (55000) y no cambia nada.
DO $reversion$
BEGIN
  IF to_regclass('public.servicio_de_turno') IS NULL THEN
    RAISE EXCEPTION '0422 no está aplicada' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.turno, public.servicio_de_turno, public.profesional_de_servicio IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.turno) OR EXISTS (SELECT 1 FROM public.servicio_de_turno) OR EXISTS (SELECT 1 FROM public.profesional_de_servicio) THEN
    RAISE EXCEPTION 'hay servicios o turnos cargados: 0422 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
  ALTER TABLE public.turno DROP COLUMN servicio_id;  -- se lleva sus dos claves y su permiso
  -- Las dos funciones del turno y sus restricciones vuelven a ser las de 0421.
  CREATE OR REPLACE FUNCTION public.turno_validar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$f$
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
$f$;
  CREATE OR REPLACE FUNCTION public.turno_verificar_ocupacion() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$f$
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
$f$;
  ALTER TABLE public.turno DROP CONSTRAINT turno_ausente_ck, DROP COLUMN ausente_por, DROP COLUMN ausente_en;
  ALTER TABLE public.turno DROP CONSTRAINT turno_estado_ck;
  ALTER TABLE public.turno ADD CONSTRAINT turno_estado_ck CHECK (estado IN ('RESERVADO', 'CANCELADO'));
  ALTER TABLE public.ocupacion_de_franja DROP CONSTRAINT ocupacion_de_franja_liberacion_ck;
  ALTER TABLE public.ocupacion_de_franja ADD CONSTRAINT ocupacion_de_franja_liberacion_ck CHECK (
    vigente = (liberada_en IS NULL AND motivo_de_liberacion IS NULL)
    AND (motivo_de_liberacion IS NULL OR motivo_de_liberacion IN ('TURNO_CANCELADO', 'VENCIDA'))
    AND (motivo_de_liberacion IS DISTINCT FROM 'VENCIDA' OR coalesce(vence_en <= liberada_en, false))
  );
  DROP TABLE public.profesional_de_servicio;
  DROP TABLE public.servicio_de_turno;
  DROP FUNCTION public.profesional_de_servicio_validar();
  DROP FUNCTION public.servicio_de_turno_validar();
  DELETE FROM public.migracion WHERE nombre = '0422_servicios_de_turno.sql';
END
$reversion$;
