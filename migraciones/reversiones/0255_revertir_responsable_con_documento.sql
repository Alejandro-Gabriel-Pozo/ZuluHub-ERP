-- Reversión de 0255: las dos funciones vuelven a mirar `es_atajo` (0214 y 0254). No toca datos. Correr como dueño, y antes que la reversión de 0254.

CREATE OR REPLACE FUNCTION folio_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.abierto_por IS DISTINCT FROM public.app_persona_id() THEN
    RAISE EXCEPTION 'la cuenta la abre la persona del contexto' USING ERRCODE = '23514', CONSTRAINT = 'folio_persona_del_contexto';
  END IF;
  IF NEW.estado <> 'ABIERTO' THEN
    RAISE EXCEPTION 'una cuenta nace abierta' USING ERRCODE = '23514', CONSTRAINT = 'folio_nace_abierto';
  END IF;
  -- El responsable se toma FOR SHARE: anonimizarlo a la vez espera, y después se ve.
  PERFORM 1 FROM public.parte p
    WHERE p.id = NEW.responsable_parte_id AND p.empresa_id = NEW.empresa_id AND p.estado = 'ACTIVA' AND NOT p.es_atajo FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'el responsable de la cuenta es un cliente identificado' USING ERRCODE = '23514', CONSTRAINT = 'folio_responsable_identificado';
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION ticket_de_habitacion_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_estado text;
  v_permite boolean;
  v_parte uuid;
BEGIN
  SELECT e.estado, e.permite_consumos, e.parte_id INTO v_estado, v_permite, v_parte FROM public.estadia e
   WHERE e.id = NEW.cargado_a_estadia_id AND e.empresa_id = NEW.empresa_id AND e.sucursal_id = NEW.sucursal_id FOR SHARE;
  IF v_estado IS DISTINCT FROM 'EN_CASA' THEN
    RAISE EXCEPTION 'solo se carga a una estadía con el huésped en la casa' USING ERRCODE = '23514', CONSTRAINT = 'ticket_estadia_no_en_casa';
  END IF;
  IF v_permite IS NOT TRUE THEN
    RAISE EXCEPTION 'la estadía no permite cargar consumos' USING ERRCODE = '23514', CONSTRAINT = 'ticket_estadia_sin_consumos';
  END IF;
  -- Solo al folio del huésped: una persona con ficha (no una agencia o empresa, ni un alta rápida) y sin otra persona como responsable de la cuenta.
  PERFORM 1 FROM public.parte p
   WHERE p.id = v_parte AND p.empresa_id = NEW.empresa_id AND p.naturaleza = 'HUMANA' AND p.estado = 'ACTIVA' AND NOT p.es_atajo FOR SHARE;
  IF NOT FOUND OR EXISTS (
    SELECT 1 FROM public.vinculo_folio_estadia v
      JOIN public.folio f ON f.id = v.folio_id AND f.empresa_id = v.empresa_id
     WHERE v.estadia_id = NEW.cargado_a_estadia_id AND v.empresa_id = NEW.empresa_id AND v.principal AND f.responsable_parte_id <> v_parte
  ) THEN
    RAISE EXCEPTION 'la estadía no permite cargar consumos: la cuenta no es del huésped' USING ERRCODE = '23514', CONSTRAINT = 'ticket_estadia_sin_consumos';
  END IF;
  RETURN NEW;
END
$$;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0255_responsable_con_documento.sql';
  END IF;
END
$$;
