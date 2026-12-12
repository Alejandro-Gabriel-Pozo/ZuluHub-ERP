-- 0173_revertir_estadias: quita las estadías; la base vuelve a como estaba con 0172 (`ocupacion_de_agenda` otra vez solo de bloqueos, con su funciones de entonces). FRENA (55000) si hay
-- estadías o si alguna ocupación es de una estadía: son el rastro de quién se alojó y cuándo, y su historial no se descarta sin decisión del dueño (avisarle antes de correrla).
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas y la reversión pasaría con datos). Repetirla con la migración ya
-- revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0173_revertir_estadias.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de 0173 del registro `migracion` para poder volver a aplicarla.
DO $$
DECLARE
  v_estadias bigint := 0;
  v_ocupaciones bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.estadia') IS NULL THEN
    RAISE EXCEPTION '0173 no está aplicada (estadia no existe)' USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_estadias FROM public.estadia;
  SELECT count(*) INTO v_ocupaciones FROM public.ocupacion_de_agenda WHERE estadia_id IS NOT NULL;
  IF v_estadias > 0 OR v_ocupaciones > 0 THEN
    RAISE EXCEPTION 'hay datos (% estadías, % ocupaciones de estadías): no se revierte sin decisión del dueño', v_estadias, v_ocupaciones
      USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER IF EXISTS ocupacion_con_estadia ON public.ocupacion_de_agenda;
DROP TRIGGER IF EXISTS estadia_con_ocupacion ON public.estadia;
DROP TRIGGER IF EXISTS estadia_sin_borrado ON public.estadia;
DROP TRIGGER IF EXISTS estadia_sin_truncate ON public.estadia;

-- `ocupacion_de_agenda` vuelve a 0172 (sin filas de estadías, así que el NOT NULL se puede restituir).
REVOKE INSERT (estadia_id) ON public.ocupacion_de_agenda FROM pedernal_app;
DROP INDEX IF EXISTS public.ocupacion_por_estadia_idx;
ALTER TABLE public.ocupacion_de_agenda DROP CONSTRAINT ocupacion_liberacion_ck;
ALTER TABLE public.ocupacion_de_agenda DROP CONSTRAINT ocupacion_de_un_solo_origen_ck;
ALTER TABLE public.ocupacion_de_agenda DROP CONSTRAINT ocupacion_estadia_fkey;
ALTER TABLE public.ocupacion_de_agenda DROP COLUMN estadia_id;
ALTER TABLE public.ocupacion_de_agenda ALTER COLUMN bloqueo_id SET NOT NULL;
ALTER TABLE public.ocupacion_de_agenda
  ADD CONSTRAINT ocupacion_liberacion_ck CHECK (
    vigente = (liberada_en IS NULL AND motivo_de_liberacion IS NULL)
    AND (motivo_de_liberacion IS NULL OR motivo_de_liberacion IN ('BLOQUEO_LEVANTADO'))
  );

-- Las funciones de 0172, tal cual estaban.
CREATE OR REPLACE FUNCTION public.ocupacion_validar_alta() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  IF NOT NEW.vigente THEN
    RAISE EXCEPTION 'una ocupación nace vigente'
      USING ERRCODE = '23514', CONSTRAINT = 'ocupacion_nace_vigente';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.bloqueo b
     WHERE b.id = NEW.bloqueo_id AND b.empresa_id = NEW.empresa_id AND b.recurso_id = NEW.recurso_id
       AND lower(NEW.noches) >= b.desde AND upper(NEW.noches) <= b.hasta
  ) THEN
    RAISE EXCEPTION 'la ocupación es de la habitación del bloqueo y de noches dentro del bloqueo'
      USING ERRCODE = '23514', CONSTRAINT = 'ocupacion_del_bloqueo';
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

CREATE OR REPLACE FUNCTION public.bloqueo_verificar_ocupacion() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_bloqueo uuid;
  v_actual public.bloqueo%ROWTYPE;
  v_efectivas datemultirange;
  v_ocupadas datemultirange;
BEGIN
  IF TG_TABLE_NAME = 'bloqueo' THEN
    v_bloqueo := NEW.id;
  ELSE
    v_bloqueo := NEW.bloqueo_id;
  END IF;
  SELECT * INTO v_actual FROM public.bloqueo WHERE id = v_bloqueo AND empresa_id = NEW.empresa_id;
  v_efectivas := datemultirange(daterange(v_actual.desde, COALESCE(v_actual.levantado_desde, v_actual.hasta), '[)'));
  SELECT COALESCE(range_agg(o.noches), '{}'::datemultirange) INTO v_ocupadas
    FROM public.ocupacion_de_agenda o
   WHERE o.bloqueo_id = v_bloqueo AND o.empresa_id = NEW.empresa_id AND o.vigente;
  IF v_ocupadas IS DISTINCT FROM v_efectivas THEN
    RAISE EXCEPTION 'las noches ocupadas de un bloqueo son sus noches efectivas'
      USING ERRCODE = '23514', CONSTRAINT = TG_NAME;
  END IF;
  RETURN NULL;
END
$$;

DROP TABLE public.estadia;
DROP FUNCTION IF EXISTS public.estadia_validar_alta();
DROP FUNCTION IF EXISTS public.estadia_validar_cambio();
DROP FUNCTION IF EXISTS public.estadia_verificar_ocupacion();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0173_estadias.sql';
  END IF;
END
$$;
