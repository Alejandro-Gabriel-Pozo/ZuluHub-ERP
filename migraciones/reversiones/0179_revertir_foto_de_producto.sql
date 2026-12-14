-- migraciones/reversiones/0179_revertir_foto_de_producto.sql   (misma forma de uso)
DO $$
DECLARE
  v_filas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'producto' AND column_name = 'foto_cuenta') THEN
    SELECT count(*) INTO v_filas FROM public.producto WHERE foto_cuenta IS NOT NULL;
  END IF;
  IF v_filas > 0 AND coalesce(current_setting('pedernal.confirmar_reversion', true), '') <> 'SI' THEN
    RAISE EXCEPTION 'hay % productos con foto cargada (no se recuperan): avisar al dueño y repetir con SET LOCAL pedernal.confirmar_reversion = ''SI''', v_filas
      USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER IF EXISTS producto_foto_declarada ON producto;
DROP FUNCTION IF EXISTS producto_foto_declarada();
ALTER TABLE producto
  DROP CONSTRAINT IF EXISTS producto_foto_ck,
  DROP COLUMN IF EXISTS foto_extension, DROP COLUMN IF EXISTS foto_version, DROP COLUMN IF EXISTS foto_id_publico,
  DROP COLUMN IF EXISTS foto_cuenta, DROP COLUMN IF EXISTS foto_proveedor, DROP COLUMN IF EXISTS foto_visible;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0179_foto_de_producto.sql';
  END IF;
END
$$;
