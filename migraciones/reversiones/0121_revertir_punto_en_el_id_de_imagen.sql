-- 0121_revertir_punto_en_el_id_de_imagen: vuelve `imagen_externa_valida` a la regla de 0077 (el id solo de `[A-Za-z0-9_-]`, sin puntos). FRENA (55000) si alguna fila guardada ya tiene un id con punto
-- (carta_publica.logo_id_publico, portal_de_empresa.imagen_id_publico / logo_id_publico, portal_tarjeta.foto_id_publico): con la regla vieja esa fila quedaría inválida y la próxima escritura la rechazaría; AVISAR AL DUEÑO
-- y resolver con respaldo, fuera de esta reversión. Sin ids con punto no se pierde ningún dato. Se corre a mano, revisada, en una sola transacción y con el rol dueño de la base (que evade RLS, o el conteo no vería
-- nada). No usa CASCADE. Se puede repetir sin que cambie nada. Borra la fila de 0121 del registro `migracion` para poder volver a aplicarla. Revertir el código y la base juntos.
--
--     BEGIN;
--     \i migraciones/reversiones/0121_revertir_punto_en_el_id_de_imagen.sql
--     COMMIT;

DO $$
DECLARE
  v_filas bigint := 0;
  v_n bigint;
  v_donde text[] := ARRAY[
    'carta_publica.logo_id_publico',
    'portal_de_empresa.imagen_id_publico',
    'portal_de_empresa.logo_id_publico',
    'portal_tarjeta.foto_id_publico'
  ];
  v_item text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS): si no, el conteo de datos no ve nada' USING ERRCODE = '55000';
  END IF;
  FOREACH v_item IN ARRAY v_donde LOOP
    -- Dinámico y solo si la columna existe (la del logo del portal es de 0120).
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = split_part(v_item, '.', 1) AND column_name = split_part(v_item, '.', 2)
    ) THEN
      EXECUTE format('SELECT count(*) FROM public.%I WHERE %I LIKE %L', split_part(v_item, '.', 1), split_part(v_item, '.', 2), '%.%') INTO v_n;
      v_filas := v_filas + v_n;
    END IF;
  END LOOP;
  IF v_filas > 0 THEN
    RAISE EXCEPTION 'hay % imágenes con punto en su id: no se revierte (quedarían inválidas); avisar al dueño y resolver con respaldo', v_filas USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION imagen_externa_valida(p_proveedor text, p_cuenta text, p_id_publico text, p_version text, p_extension text)
  RETURNS boolean LANGUAGE sql IMMUTABLE
  SET search_path = pg_catalog, public, pg_temp AS
$$
  SELECT CASE
    WHEN p_proveedor IS NULL AND p_cuenta IS NULL AND p_id_publico IS NULL AND p_version IS NULL AND p_extension IS NULL THEN true
    WHEN p_proveedor IS NULL OR p_cuenta IS NULL OR p_id_publico IS NULL OR p_version IS NULL OR p_extension IS NULL THEN false
    ELSE p_proveedor IN ('CLOUDINARY')
      AND p_cuenta ~ '^[a-z0-9_-]{1,64}$'
      AND char_length(p_id_publico) BETWEEN 1 AND 200
      AND p_id_publico ~ '^[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*$'
      AND p_version ~ '^[1-9][0-9]{0,11}$'
      AND p_extension IN ('jpg', 'jpeg', 'png', 'webp')
  END
$$;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0121_punto_en_el_id_de_imagen.sql';
  END IF;
END
$$;
