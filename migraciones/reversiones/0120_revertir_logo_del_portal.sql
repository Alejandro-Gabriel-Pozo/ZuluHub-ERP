-- 0120_revertir_logo_del_portal: deshace 0120 (el logo de la empresa en el portal). DESTRUCTIVA si algún portal tiene un logo cargado: PIERDE esa dirección. FRENA (55000) si existe al menos una fila con logo;
-- AVISAR AL DUEÑO y resolver con respaldo, fuera de esta reversión. Sin logos cargados no se pierde ningún dato: quita las cinco columnas (y con ellas su restricción y sus permisos). Revertir el código y la base juntos:
-- con el código nuevo sin las columnas, leer o guardar el portal falla (cerrado). Se corre a mano, revisada, en una sola transacción y con el rol dueño de la base (que evade RLS, o el conteo no vería nada). No usa
-- CASCADE. Se puede repetir sin que cambie nada. Borra la fila de 0120 del registro `migracion` para poder volver a aplicarla.
--
--     BEGIN;
--     \i migraciones/reversiones/0120_revertir_logo_del_portal.sql
--     COMMIT;

DO $$
DECLARE
  v_filas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS): si no, el conteo de datos no ve nada' USING ERRCODE = '55000';
  END IF;
  -- Dinámico: sin la columna (segunda corrida) la consulta no se puede ni planificar.
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'portal_de_empresa' AND column_name = 'logo_proveedor') THEN
    EXECUTE 'SELECT count(*) FROM public.portal_de_empresa WHERE logo_proveedor IS NOT NULL' INTO v_filas;
  END IF;
  IF v_filas > 0 THEN
    RAISE EXCEPTION 'hay % portales con logo cargado: no se revierte (perdería esas direcciones); avisar al dueño y resolver con respaldo', v_filas USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE IF EXISTS portal_de_empresa
  DROP COLUMN IF EXISTS logo_proveedor,
  DROP COLUMN IF EXISTS logo_cuenta,
  DROP COLUMN IF EXISTS logo_id_publico,
  DROP COLUMN IF EXISTS logo_version,
  DROP COLUMN IF EXISTS logo_extension;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0120_logo_del_portal.sql';
  END IF;
END
$$;
