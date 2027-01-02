-- 0491_retencion_por_consulta (compatible hacia atrás): la ocupación de agenda admite una RETENCIÓN de una consulta, con vencimiento.
DO $$
BEGIN
  IF to_regclass('public.consulta') IS NULL OR to_regclass('public.ocupacion_de_agenda') IS NULL THEN
    RAISE EXCEPTION '0491 requiere 0490 y 0314 aplicadas antes' USING ERRCODE = '55000';
  END IF;
END
$$;
LOCK TABLE public.bloqueo, public.ocupacion_de_agenda IN ACCESS EXCLUSIVE MODE;

ALTER TABLE public.ocupacion_de_agenda ADD COLUMN consulta_id uuid, ADD COLUMN vence_en timestamptz;
ALTER TABLE public.ocupacion_de_agenda
  ADD CONSTRAINT ocupacion_consulta_fkey FOREIGN KEY (consulta_id, empresa_id, sucursal_id) REFERENCES public.consulta (id, empresa_id, sucursal_id);
ALTER TABLE public.ocupacion_de_agenda DROP CONSTRAINT ocupacion_de_un_solo_origen_ck;
ALTER TABLE public.ocupacion_de_agenda
  ADD CONSTRAINT ocupacion_de_un_solo_origen_ck CHECK (num_nonnulls(bloqueo_id, estadia_id, consulta_id) = 1),
  ADD CONSTRAINT ocupacion_vencimiento_ck CHECK ((consulta_id IS NULL) = (vence_en IS NULL) AND (vence_en IS NULL OR (vence_en > creada_en AND vence_en <= creada_en + interval '168 hours')));
ALTER TABLE public.ocupacion_de_agenda DROP CONSTRAINT ocupacion_liberacion_ck;
ALTER TABLE public.ocupacion_de_agenda
  ADD CONSTRAINT ocupacion_liberacion_ck CHECK (
    vigente = (liberada_en IS NULL AND motivo_de_liberacion IS NULL)
    AND (motivo_de_liberacion IS NULL
         OR (bloqueo_id IS NOT NULL AND motivo_de_liberacion = 'BLOQUEO_LEVANTADO')
         OR (estadia_id IS NOT NULL AND motivo_de_liberacion IN
              ('ESTADIA_CANCELADA', 'NO_SHOW', 'SALIDA_ANTICIPADA', 'ESTADIA_REPROGRAMADA', 'BLOQUEO_CARGADO', 'BLOQUEO_RETIRADO'))
         OR (consulta_id IS NOT NULL AND motivo_de_liberacion = 'RETENCION_LIBERADA')
         OR (consulta_id IS NOT NULL AND motivo_de_liberacion = 'VENCIDA' AND coalesce(vence_en <= liberada_en, false)))
  );
CREATE INDEX ocupacion_por_consulta_idx ON public.ocupacion_de_agenda (empresa_id, consulta_id) WHERE consulta_id IS NOT NULL;
-- Índice chico (solo retenciones vivas): es lo único que mira el disparador de abajo.
CREATE INDEX ocupacion_retencion_vigente_idx ON public.ocupacion_de_agenda (empresa_id, recurso_id) WHERE vigente AND vence_en IS NOT NULL;

CREATE OR REPLACE FUNCTION ocupacion_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_estado text;
  v_ya_la_tenia boolean;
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
  ELSIF NEW.consulta_id IS NOT NULL THEN
    PERFORM 1 FROM public.consulta c
      WHERE c.id = NEW.consulta_id AND c.empresa_id = NEW.empresa_id AND c.estado IN ('NUEVA', 'EN_SEGUIMIENTO') AND c.anonimizada_en IS NULL FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'solo una consulta abierta retiene' USING ERRCODE = '23514', CONSTRAINT = 'ocupacion_de_la_consulta';
    END IF;
  ELSE
    SELECT e.estado INTO v_estado FROM public.estadia e WHERE e.id = NEW.estadia_id AND e.empresa_id = NEW.empresa_id;
    IF v_estado IS NULL OR NOT (v_estado IN ('CONFIRMADA', 'EN_CASA') OR (v_estado = 'FINALIZADA' AND COALESCE((
      SELECT range_agg(o.noches) @> NEW.noches FROM public.ocupacion_de_agenda o
       WHERE o.empresa_id = NEW.empresa_id AND o.estadia_id = NEW.estadia_id AND o.recurso_id = NEW.recurso_id
         AND o.motivo_de_liberacion = 'BLOQUEO_RETIRADO' AND o.liberada_en = NEW.creada_en
    ), false))) THEN
      RAISE EXCEPTION 'la ocupación es de una estadía abierta'
        USING ERRCODE = '23514', CONSTRAINT = 'ocupacion_de_la_estadia';
    END IF;
    IF NEW.bajo_bloqueo_id IS NOT NULL THEN
      v_ya_la_tenia := COALESCE((
        SELECT range_agg(o.noches) @> NEW.noches FROM public.ocupacion_de_agenda o
         WHERE o.empresa_id = NEW.empresa_id AND o.estadia_id = NEW.estadia_id AND o.recurso_id = NEW.recurso_id
           AND (o.vigente OR o.liberada_en = NEW.creada_en)
      ), false);
      IF NOT v_ya_la_tenia THEN
        RAISE EXCEPTION 'una noche bloqueada solo la conserva quien ya la tenía'
          USING ERRCODE = '23514', CONSTRAINT = 'ocupacion_bajo_bloqueo_sin_noche_previa';
      END IF;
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
     OR NEW.estadia_id IS DISTINCT FROM OLD.estadia_id OR NEW.bajo_bloqueo_id IS DISTINCT FROM OLD.bajo_bloqueo_id
     OR NEW.consulta_id IS DISTINCT FROM OLD.consulta_id OR NEW.vence_en IS DISTINCT FROM OLD.vence_en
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

-- Un solo lugar para todos los que ocupan (reserva, bloqueo, reprogramación): lo vencido se libera antes de entrar.
CREATE FUNCTION public.ocupacion_liberar_vencidas() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  UPDATE public.ocupacion_de_agenda o
     SET vigente = false, liberada_en = NEW.creada_en, motivo_de_liberacion = 'VENCIDA'
   WHERE o.empresa_id = NEW.empresa_id AND o.recurso_id = NEW.recurso_id AND o.vigente
     AND o.vence_en IS NOT NULL AND o.vence_en <= NEW.creada_en AND o.noches && NEW.noches;
  RETURN NEW;
END
$$;
CREATE TRIGGER ocupacion_liberar_vencidas BEFORE INSERT ON public.ocupacion_de_agenda FOR EACH ROW EXECUTE FUNCTION public.ocupacion_liberar_vencidas();

-- Diferido: una consulta reservada o descartada no deja nada retenido.
CREATE FUNCTION public.consulta_sin_retencion_al_cerrar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.ocupacion_de_agenda o JOIN public.consulta c ON c.id = o.consulta_id AND c.empresa_id = o.empresa_id
     WHERE o.empresa_id = NEW.empresa_id AND o.consulta_id = NEW.id AND o.vigente AND c.estado IN ('RESERVADA', 'DESCARTADA')
  ) THEN
    RAISE EXCEPTION 'una consulta cerrada no retiene habitaciones' USING ERRCODE = '23514', CONSTRAINT = 'consulta_cerrada_sin_retencion';
  END IF;
  RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER consulta_cerrada_sin_retencion AFTER UPDATE ON public.consulta
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.consulta_sin_retencion_al_cerrar();

GRANT INSERT (consulta_id, vence_en) ON public.ocupacion_de_agenda TO pedernal_app;
