-- 0471_candado_de_ingreso_sin_limpieza: D-1 del dueño («no permitir que se marque un check-in en una habitación que jamás pasó por el proceso de limpieza según el sistema»).
-- ADITIVA: una función y un disparador sobre `estadia`. No toca filas.
--
--  * Solo CONFIRMADA → EN_CASA (registrar la entrada). Deshacer la salida (FINALIZADA → EN_CASA) y mudar a quien ya está adentro no pasan por acá.
--  * Con la función apagada no mira nada. Toma la habitación: «marcar sucia» y «entrar» a la vez se ordenan.
--  * Cerrado: sin hora de entrada se mira el ahora de la base; sin habitación (hoy imposible: `recurso_id` es obligatoria) se toma por sucia.
--  * D-4: lista con un armado no sirve para una reserva que pide otro.
--  * Se revierte en orden inverso: 0471 ANTES que 0470.
--  * Reversión: `migraciones/reversiones/0471_revertir_candado_de_ingreso_sin_limpieza.sql`. FRENA (55000) si alguna empresa tiene la función encendida.

DO $$
BEGIN
  IF to_regprocedure('public.estado_de_preparacion(uuid, uuid, timestamptz)') IS NULL THEN
    RAISE EXCEPTION '0471 requiere 0470 aplicada antes' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE FUNCTION estadia_exigir_habitacion_lista() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_armado uuid;
BEGIN
  IF NOT public.limpieza_encendida(NEW.empresa_id) THEN
    RETURN NEW;
  END IF;
  PERFORM 1 FROM public.recurso r WHERE r.id = NEW.recurso_id AND r.empresa_id = NEW.empresa_id FOR NO KEY UPDATE;
  SELECT e.armado_id INTO v_armado FROM public.evento_de_preparacion e
   WHERE e.empresa_id = NEW.empresa_id AND e.recurso_id = NEW.recurso_id ORDER BY e.numero DESC LIMIT 1;
  IF public.estado_de_preparacion(NEW.empresa_id, NEW.recurso_id, coalesce(NEW.entrada_registrada_en, now())) <> 'LISTA'
     OR (v_armado IS NOT NULL AND NEW.armado_id IS NOT NULL AND v_armado <> NEW.armado_id) THEN
    RAISE EXCEPTION 'la habitación no está lista' USING ERRCODE = '23514', CONSTRAINT = 'estadia_habitacion_lista';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER estadia_habitacion_lista BEFORE UPDATE OF estado ON estadia FOR EACH ROW
  WHEN (OLD.estado = 'CONFIRMADA' AND NEW.estado = 'EN_CASA') EXECUTE FUNCTION estadia_exigir_habitacion_lista();

REVOKE ALL ON FUNCTION estadia_exigir_habitacion_lista() FROM PUBLIC;
