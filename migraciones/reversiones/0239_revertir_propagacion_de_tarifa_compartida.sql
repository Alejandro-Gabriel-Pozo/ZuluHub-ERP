-- 0239_revertir_propagacion_de_tarifa_compartida: la base vuelve a como estaba tras 0237 (una tarifa vinculada no se edita). No toca datos: lo ya propagado queda como está.
--     \i migraciones/reversiones/0239_revertir_propagacion_de_tarifa_compartida.sql
-- No usa CASCADE. Borra solo la fila de 0239 del registro `migracion` para poder volver a aplicarla.

DO $$
BEGIN
  IF to_regprocedure('public.tarifa_compartida_pareja()') IS NULL THEN
    RAISE EXCEPTION '0239 no está aplicada (tarifa_compartida_pareja no existe)' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER periodo_compartido_parejo ON public.periodo_de_tarifa;
DROP TRIGGER tarifa_compartida_pareja ON public.tarifa;
DROP FUNCTION public.tarifa_compartida_pareja();

CREATE OR REPLACE FUNCTION tarifa_vinculada_sin_edicion() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF OLD.compartida_id IS NOT NULL AND (NEW.nombre IS DISTINCT FROM OLD.nombre OR NEW.redondeo IS DISTINCT FROM OLD.redondeo OR NEW.estado IS DISTINCT FROM OLD.estado) THEN
    RAISE EXCEPTION 'una tarifa vinculada no se edita'
      USING ERRCODE = '23514', CONSTRAINT = 'tarifa_vinculada_sin_edicion';
  END IF;
  IF OLD.compartida_id IS NOT NULL AND NEW.compartida_id IS NOT NULL AND NEW.compartida_id IS DISTINCT FROM OLD.compartida_id THEN
    RAISE EXCEPTION 'una tarifa vinculada no pasa de una compartida a otra'
      USING ERRCODE = '23514', CONSTRAINT = 'tarifa_vinculada_no_se_muda';
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION tarifa_vinculada_sin_partes_nuevas() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_compartida uuid;
BEGIN
  SELECT t.compartida_id INTO v_compartida FROM public.tarifa t WHERE t.id = NEW.tarifa_id AND t.empresa_id = NEW.empresa_id FOR SHARE;
  IF v_compartida IS NOT NULL THEN
    RAISE EXCEPTION 'una tarifa vinculada no se edita'
      USING ERRCODE = '23514', CONSTRAINT = 'tarifa_vinculada_sin_edicion';
  END IF;
  RETURN NEW;
END
$$;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0239_propagacion_de_tarifa_compartida.sql';
  END IF;
END
$$;
