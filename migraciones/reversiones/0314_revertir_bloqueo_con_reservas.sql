-- Reversión de 0314. FRENA (55000) si algo quedó marcado (o se marcó alguna vez): volver a la exclusión de 0173 dejaría dos cosas en la misma habitación y noche.
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas y la reversión pasaría con datos). Repetirla ya revertida avisa
-- (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0314_revertir_bloqueo_con_reservas.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de 0314 del registro `migracion` para poder volver a aplicarla.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('public.ocupacion_de_agenda') AND attname = 'bajo_bloqueo_id' AND NOT attisdropped) THEN
    RAISE EXCEPTION '0314 no está aplicada' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.bloqueo, public.ocupacion_de_agenda IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.ocupacion_de_agenda
              WHERE bajo_bloqueo_id IS NOT NULL OR motivo_de_liberacion IN ('BLOQUEO_CARGADO', 'BLOQUEO_RETIRADO')) THEN
    RAISE EXCEPTION 'hay reservas bajo un bloqueo: 0314 no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER bloqueo_cubre_lo_marcado ON public.bloqueo;
DROP TRIGGER ocupacion_bajo_bloqueo_cubierta ON public.ocupacion_de_agenda;
DROP FUNCTION public.ocupacion_verificar_bajo_bloqueo();

-- Las dos funciones vuelven a ser las de 0173.
CREATE OR REPLACE FUNCTION public.ocupacion_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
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
    IF NOT EXISTS (
      SELECT 1 FROM public.estadia e
       WHERE e.id = NEW.estadia_id AND e.empresa_id = NEW.empresa_id AND e.estado IN ('CONFIRMADA', 'EN_CASA')
    ) THEN
      RAISE EXCEPTION 'la ocupación es de una estadía abierta'
        USING ERRCODE = '23514', CONSTRAINT = 'ocupacion_de_la_estadia';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION public.ocupacion_validar_cambio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id OR NEW.sucursal_id IS DISTINCT FROM OLD.sucursal_id
     OR NEW.recurso_id IS DISTINCT FROM OLD.recurso_id OR NEW.noches IS DISTINCT FROM OLD.noches OR NEW.bloqueo_id IS DISTINCT FROM OLD.bloqueo_id
     OR NEW.estadia_id IS DISTINCT FROM OLD.estadia_id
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

DROP INDEX public.ocupacion_bajo_bloqueo_idx;
ALTER TABLE public.ocupacion_de_agenda DROP CONSTRAINT ocupacion_bajo_bloqueo_sin_superposicion;
ALTER TABLE public.ocupacion_de_agenda DROP CONSTRAINT ocupacion_de_agenda_sin_superposicion;
ALTER TABLE public.ocupacion_de_agenda
  ADD CONSTRAINT ocupacion_de_agenda_sin_superposicion EXCLUDE USING gist (
    empresa_id WITH =, recurso_id WITH =, noches WITH &&
  ) WHERE (vigente);
ALTER TABLE public.ocupacion_de_agenda DROP CONSTRAINT ocupacion_liberacion_ck;
ALTER TABLE public.ocupacion_de_agenda
  ADD CONSTRAINT ocupacion_liberacion_ck CHECK (
    vigente = (liberada_en IS NULL AND motivo_de_liberacion IS NULL)
    AND (motivo_de_liberacion IS NULL
         OR (bloqueo_id IS NOT NULL AND motivo_de_liberacion = 'BLOQUEO_LEVANTADO')
         OR (estadia_id IS NOT NULL AND motivo_de_liberacion IN ('ESTADIA_CANCELADA', 'NO_SHOW', 'SALIDA_ANTICIPADA', 'ESTADIA_REPROGRAMADA')))
  );
ALTER TABLE public.ocupacion_de_agenda DROP CONSTRAINT ocupacion_bajo_bloqueo_de_estadia_ck;
ALTER TABLE public.ocupacion_de_agenda DROP CONSTRAINT ocupacion_bajo_bloqueo_fkey;
ALTER TABLE public.ocupacion_de_agenda DROP COLUMN bajo_bloqueo_id;
DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0314_bloqueo_con_reservas.sql';
  END IF;
END
$$;
