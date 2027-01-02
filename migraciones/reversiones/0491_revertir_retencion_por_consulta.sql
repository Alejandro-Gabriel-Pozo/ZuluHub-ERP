-- Reversión de 0491. FRENA (55000) si alguna vez hubo una retención (se perdería el rastro).
DO $reversion$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('public.ocupacion_de_agenda') AND attname = 'consulta_id' AND NOT attisdropped) THEN
    RAISE EXCEPTION '0491 no está aplicada' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.bloqueo, public.ocupacion_de_agenda IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.ocupacion_de_agenda WHERE consulta_id IS NOT NULL) THEN
    RAISE EXCEPTION 'hubo retenciones: 0491 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
  DROP TRIGGER consulta_cerrada_sin_retencion ON public.consulta;
  DROP FUNCTION public.consulta_sin_retencion_al_cerrar();
  DROP TRIGGER ocupacion_liberar_vencidas ON public.ocupacion_de_agenda;
  DROP FUNCTION public.ocupacion_liberar_vencidas();
  -- Las dos funciones, con el texto literal de 0314.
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
  ALTER TABLE public.ocupacion_de_agenda DROP CONSTRAINT ocupacion_vencimiento_ck, DROP CONSTRAINT ocupacion_de_un_solo_origen_ck, DROP CONSTRAINT ocupacion_liberacion_ck, DROP CONSTRAINT ocupacion_consulta_fkey;
  DROP INDEX public.ocupacion_por_consulta_idx, public.ocupacion_retencion_vigente_idx;
  ALTER TABLE public.ocupacion_de_agenda DROP COLUMN consulta_id, DROP COLUMN vence_en;
  ALTER TABLE public.ocupacion_de_agenda ADD CONSTRAINT ocupacion_de_un_solo_origen_ck CHECK ((bloqueo_id IS NULL) <> (estadia_id IS NULL));
  ALTER TABLE public.ocupacion_de_agenda ADD CONSTRAINT ocupacion_liberacion_ck CHECK (
    vigente = (liberada_en IS NULL AND motivo_de_liberacion IS NULL)
    AND (motivo_de_liberacion IS NULL
         OR (bloqueo_id IS NOT NULL AND motivo_de_liberacion = 'BLOQUEO_LEVANTADO')
         OR (estadia_id IS NOT NULL AND motivo_de_liberacion IN
              ('ESTADIA_CANCELADA', 'NO_SHOW', 'SALIDA_ANTICIPADA', 'ESTADIA_REPROGRAMADA', 'BLOQUEO_CARGADO', 'BLOQUEO_RETIRADO'))));
  DELETE FROM public.migracion WHERE nombre = '0491_retencion_por_consulta.sql';
END
$reversion$;
