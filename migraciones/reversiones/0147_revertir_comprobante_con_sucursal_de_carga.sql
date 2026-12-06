-- 0147_revertir_comprobante_con_sucursal_de_carga: deshace 0147_comprobante_con_sucursal_de_carga (borra la columna `sucursal_de_carga_id` de `comprobante_de_proveedor` y su clave foránea).
--
-- NO se puede deshacer con datos guardados: FRENA si alguna factura ya guardó su sucursal de carga (borrar la columna perdería de dónde se cargó cada una y con qué alcance puede anularla quien la cargó). Hay que avisar al dueño
-- antes. Sin filas con sucursal de carga no se pierde nada. El código de antes no nombra la columna: no hace falta revertir para volver a una versión anterior de la aplicación.
--
-- Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola transacción y con el rol dueño de la base (que evade RLS, o el conteo no
-- vería nada):
--
--     BEGIN;
--     \i migraciones/reversiones/0147_revertir_comprobante_con_sucursal_de_carga.sql
--     COMMIT;
--
-- Solo borra su propia fila del registro `migracion`, para poder volver a aplicarla. Se puede repetir sin que cambie nada.

DO $$
DECLARE
  v_filas bigint := 0;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'la reversión se corre con el rol dueño de la base (sin él no se pueden contar las filas)' USING ERRCODE = '42501';
  END IF;
  IF to_regclass('public.comprobante_de_proveedor') IS NULL THEN
    RAISE EXCEPTION 'no existe comprobante_de_proveedor: 0037 no está aplicada, no hay nada que revertir acá' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'comprobante_de_proveedor' AND column_name = 'sucursal_de_carga_id'
  ) THEN
    EXECUTE 'SELECT count(*) FROM public.comprobante_de_proveedor WHERE sucursal_de_carga_id IS NOT NULL' INTO v_filas;
    IF v_filas > 0 THEN
      RAISE EXCEPTION 'hay % comprobantes con sucursal de carga guardada: no se revierte 0147 sin avisar al dueño (se perdería de qué sucursal se cargó cada uno)', v_filas
        USING ERRCODE = '55000';
    END IF;
  END IF;
END
$$;

ALTER TABLE comprobante_de_proveedor DROP CONSTRAINT IF EXISTS cp_sucursal_de_carga_fkey;
ALTER TABLE comprobante_de_proveedor DROP COLUMN IF EXISTS sucursal_de_carga_id;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0147_comprobante_con_sucursal_de_carga.sql';
  END IF;
END
$$;
