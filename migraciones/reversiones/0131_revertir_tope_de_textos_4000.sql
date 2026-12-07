-- 0131_revertir_tope_de_textos_4000: deshace 0131_tope_de_textos_4000 (el tope de textos por marca vuelve a 2000, el de 0041).
--
-- NO borra datos, pero FRENA si alguna versión de marca tiene más de 2000 claves en su vocabulario: con el tope viejo esa fila no se podría volver a
-- guardar. Hay que recortar ese vocabulario antes (y avisar al dueño de la marca).
--
-- Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola
-- transacción y con el rol dueño de la base (que evade RLS, o el conteo no vería nada):
--
--     BEGIN;
--     \i migraciones/reversiones/0131_revertir_tope_de_textos_4000.sql
--     COMMIT;
--
-- Solo borra su propia fila del registro `migracion`, para poder volver a aplicarla. Se puede repetir sin que cambie nada.

DO $$
DECLARE
  v_excedidas bigint;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'la reversión se corre con el rol dueño de la base (sin él no se pueden contar los vocabularios)' USING ERRCODE = '42501';
  END IF;
  IF to_regclass('public.version_de_marca') IS NOT NULL THEN
    SELECT count(*) INTO v_excedidas
      FROM public.version_de_marca
     WHERE (SELECT count(*) FROM jsonb_object_keys(vocabulario)) > 2000;
    IF v_excedidas > 0 THEN
      RAISE EXCEPTION 'hay % versiones de marca con más de 2000 textos: recortar esos vocabularios antes de revertir', v_excedidas
        USING ERRCODE = '55000';
    END IF;
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION vocabulario_valido_ampliado(v jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE
  SET search_path = pg_catalog, public, pg_temp AS
$$
  SELECT CASE
    WHEN v IS NULL OR jsonb_typeof(v) <> 'object' THEN false
    ELSE (SELECT count(*) FROM jsonb_object_keys(v)) <= 2000
         AND coalesce((
           SELECT bool_and(public.vocabulario_valido(tramos.tramo))
             FROM (
               SELECT jsonb_object_agg(numeradas.clave, numeradas.texto) AS tramo
                 FROM (
                   SELECT e.key AS clave, e.value AS texto, row_number() OVER (ORDER BY e.key) / 500 AS grupo
                     FROM jsonb_each(v) AS e
                 ) AS numeradas
                GROUP BY numeradas.grupo
             ) AS tramos
         ), true)
  END
$$;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0131_tope_de_textos_4000.sql';
  END IF;
END
$$;
