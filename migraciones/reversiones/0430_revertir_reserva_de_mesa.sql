-- FRENA (55000) si hay reservas de mesa u ocupaciones de mesa. Deja CHECK y función como 0422.
DO $reversion$
BEGIN
  IF to_regclass('public.reserva_de_mesa') IS NULL THEN RAISE EXCEPTION '0430 no está aplicada' USING ERRCODE = '55000'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita evadir RLS' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.reserva_de_mesa, public.reserva_de_mesa_estado, public.ocupacion_de_franja IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.reserva_de_mesa) OR EXISTS (SELECT 1 FROM public.ocupacion_de_franja WHERE tipo = 'MESA') THEN
    RAISE EXCEPTION 'hay reservas de mesa: 0430 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
  DROP TRIGGER ocupacion_de_franja_con_reserva_de_mesa ON public.ocupacion_de_franja;
  CREATE OR REPLACE FUNCTION public.ocupacion_de_franja_validar() RETURNS trigger LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp AS
  $f$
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
$f$;
  ALTER TABLE public.ocupacion_de_franja
    DROP CONSTRAINT ocupacion_de_franja_tipo_ck, DROP CONSTRAINT ocupacion_de_franja_dueno_ck, DROP CONSTRAINT ocupacion_de_franja_liberacion_ck;
  ALTER TABLE public.ocupacion_de_franja DROP COLUMN reserva_de_mesa_id;
  ALTER TABLE public.ocupacion_de_franja
    ADD CONSTRAINT ocupacion_de_franja_tipo_ck CHECK (tipo IN ('TURNO')),
    ADD CONSTRAINT ocupacion_de_franja_dueno_ck CHECK (num_nonnulls(turno_id) = 1 AND (tipo = 'TURNO') = (turno_id IS NOT NULL)),
    ADD CONSTRAINT ocupacion_de_franja_liberacion_ck CHECK (
      vigente = (liberada_en IS NULL AND motivo_de_liberacion IS NULL)
      AND (motivo_de_liberacion IS NULL OR motivo_de_liberacion IN ('TURNO_CANCELADO', 'TURNO_AUSENTE', 'VENCIDA'))
      AND (motivo_de_liberacion IS DISTINCT FROM 'VENCIDA' OR coalesce(vence_en <= liberada_en, false)));
  DROP TABLE public.reserva_de_mesa_estado;
  DROP TABLE public.reserva_de_mesa;
  DROP FUNCTION public.reserva_de_mesa_verificar();
  DROP FUNCTION public.reserva_de_mesa_validar();
  DELETE FROM public.migracion WHERE nombre = '0430_reserva_de_mesa.sql';
END
$reversion$;
