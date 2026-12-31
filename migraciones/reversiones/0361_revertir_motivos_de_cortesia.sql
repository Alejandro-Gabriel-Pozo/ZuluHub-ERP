-- 0361_revertir_motivos_de_cortesia: deshace 0361_motivos_de_cortesia (saca la lista «CORTESIA» y la tabla `cortesia_de_ticket`, y vuelve la siembra de empresas nuevas a la de la 0290).
-- FRENA (55000) si algún ticket ya tiene motivo, o si alguna empresa cargó o cambió un motivo de cortesía: es registro y configuración suya.
-- Se corre ANTES que la reversión de la 0290. Necesita un rol que evada RLS. Este script NO lo aplica el ejecutor de migraciones: se corre a mano, revisado:
--
--     BEGIN;
--     \i migraciones/reversiones/0361_revertir_motivos_de_cortesia.sql
--     COMMIT;
--
-- Se puede repetir sin que cambie nada. Es UN SOLO bloque: si el freno salta, nada de lo que sigue corre.
DO $$
DECLARE
  v_filas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.cortesia_de_ticket') IS NOT NULL THEN
    LOCK TABLE public.cortesia_de_ticket IN ACCESS EXCLUSIVE MODE;
    SELECT count(*) INTO v_filas FROM public.cortesia_de_ticket;
    IF v_filas > 0 THEN
      RAISE EXCEPTION 'hay tickets con motivo de cortesía (% filas): no se revierte sin decisión del dueño', v_filas USING ERRCODE = '55000';
    END IF;
  END IF;
  IF to_regclass('public.motivo') IS NOT NULL THEN
    LOCK TABLE public.motivo IN ACCESS EXCLUSIVE MODE;
    SELECT count(*) INTO v_filas FROM public.motivo WHERE lista = 'CORTESIA' AND (creado_por IS NOT NULL OR version > 1);
    IF v_filas > 0 THEN
      RAISE EXCEPTION 'hay motivos de cortesía cargados o cambiados por las empresas (% filas): no se revierte sin decisión del dueño', v_filas USING ERRCODE = '55000';
    END IF;
  END IF;

  DROP TABLE IF EXISTS public.cortesia_de_ticket;

  IF to_regclass('public.motivo') IS NOT NULL THEN
    ALTER POLICY motivo_plataforma_sembrar ON public.motivo WITH CHECK (fijo AND texto = 'Otro');
    CREATE OR REPLACE FUNCTION public.motivo_sembrar_otro() RETURNS trigger LANGUAGE plpgsql
      SET search_path = pg_catalog, public, pg_temp AS
    $f$
    BEGIN
      INSERT INTO public.motivo (empresa_id, lista, tipo, texto, fijo)
      SELECT NEW.id, t.lista, t.tipo, 'Otro', true FROM public.motivo_tipo t WHERE t.de_otro
      ON CONFLICT DO NOTHING;
      RETURN NULL;
    END
    $f$;
    ALTER TABLE public.motivo DISABLE TRIGGER motivo_sin_borrado;
    DELETE FROM public.motivo WHERE lista = 'CORTESIA';
    ALTER TABLE public.motivo ENABLE TRIGGER motivo_sin_borrado;
    ALTER TABLE public.motivo_tipo DISABLE TRIGGER motivo_tipo_solo_insercion;
    DELETE FROM public.motivo_tipo WHERE lista = 'CORTESIA';
    ALTER TABLE public.motivo_tipo ENABLE TRIGGER motivo_tipo_solo_insercion;
  END IF;

  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0361_motivos_de_cortesia.sql';
  END IF;
END
$$;
