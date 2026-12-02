-- 0127_revertir_grupo_en_la_guia_de_la_carta: deshace 0127_grupo_en_la_guia_de_la_carta: saca el CHECK y la columna `grupo_de_elecciones.aparece_en_la_guia` (con sus privilegios).
--
-- DESTRUCTIVA si hay datos: BORRA la marca de los grupos que el comerciante puso en la guía de la carta (la guía queda sin esos grupos hasta volver a marcarlos). Los grupos, sus opciones,
-- precios y consumo NO se tocan. Hay que AVISAR AL DUEÑO antes de correrla si hay algún grupo marcado. El código que lee esta columna falla sin ella: conviene bajarlo primero.
--
-- Este script NO lo aplica el ejecutor de migraciones: se corre a mano, revisado, en una sola transacción y con el rol dueño de la base (que evade RLS, o el conteo no vería nada):
--
--     BEGIN;
--     SET LOCAL pedernal.confirmar_reversion = 'SI';   -- solo si hay algún grupo marcado
--     \i migraciones/reversiones/0127_revertir_grupo_en_la_guia_de_la_carta.sql
--     COMMIT;
--
-- No usa CASCADE. Solo borra su propia fila del registro `migracion`. Se puede repetir sin que cambie nada.

DO $$
DECLARE
  v_marcados bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS): si no, el conteo de datos no ve nada'
      USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'grupo_de_elecciones' AND column_name = 'aparece_en_la_guia') THEN
    EXECUTE 'SELECT count(*) FROM public.grupo_de_elecciones WHERE aparece_en_la_guia' INTO v_marcados;
  END IF;
  IF v_marcados > 0 AND coalesce(current_setting('pedernal.confirmar_reversion', true), '') <> 'SI' THEN
    RAISE EXCEPTION 'hay % grupos marcados en la guía que esta reversión desmarcaría: avisar al dueño y repetir con SET LOCAL pedernal.confirmar_reversion = ''SI''', v_marcados
      USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE grupo_de_elecciones DROP CONSTRAINT IF EXISTS grupo_de_elecciones_guia_ck;
ALTER TABLE grupo_de_elecciones DROP COLUMN IF EXISTS aparece_en_la_guia;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0127_grupo_en_la_guia_de_la_carta.sql';
  END IF;
END
$$;
