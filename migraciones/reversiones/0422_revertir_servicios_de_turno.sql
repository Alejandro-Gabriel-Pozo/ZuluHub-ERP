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
  -- turno_validar vuelve a ser la de 0421 (copiada entera).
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
  DROP TABLE public.profesional_de_servicio;
  DROP TABLE public.servicio_de_turno;
  DROP FUNCTION public.profesional_de_servicio_validar();
  DROP FUNCTION public.servicio_de_turno_validar();
  DELETE FROM public.migracion WHERE nombre = '0422_servicios_de_turno.sql';
END
$reversion$;
