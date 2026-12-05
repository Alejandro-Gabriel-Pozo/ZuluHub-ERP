-- 0136_revertir_reintegro_de_proveedor: deshace 0136_reintegro_de_proveedor (borra las dos tablas y sus funciones).
--
-- NO se puede deshacer con filas guardadas: FRENA si hay alguna en cualquiera de las dos tablas (borrarlas sería perder reintegros de proveedores, sus medios y quién los cargó). Hay que avisar al dueño antes: los asientos del
-- libro de saldos que esos reintegros dejaron NO se tocan acá (quedarían sin su reintegro de origen). Sin filas no se pierde nada.
--
-- Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola transacción y con el rol dueño de la base (que evade RLS, o el conteo no
-- vería nada):
--
--     BEGIN;
--     \i migraciones/reversiones/0136_revertir_reintegro_de_proveedor.sql
--     COMMIT;
--
-- Solo borra su propia fila del registro `migracion`, para poder volver a aplicarla. Se puede repetir sin que cambie nada. NO toca `pago_a_cuenta_hoy` (es de 0133).

DO $$
DECLARE
  v_filas bigint := 0;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'la reversión se corre con el rol dueño de la base (sin él no se pueden contar las filas)' USING ERRCODE = '42501';
  END IF;
  IF to_regclass('public.reintegro_de_proveedor') IS NOT NULL THEN
    v_filas := v_filas + (SELECT count(*) FROM public.reintegro_de_proveedor);
  END IF;
  IF to_regclass('public.medio_de_reintegro') IS NOT NULL THEN
    v_filas := v_filas + (SELECT count(*) FROM public.medio_de_reintegro);
  END IF;
  IF v_filas > 0 THEN
    RAISE EXCEPTION 'hay % filas de reintegros de proveedores y sus medios guardadas: no se revierte 0136 sin avisar al dueño (se perderían reintegros)', v_filas
      USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TABLE IF EXISTS medio_de_reintegro;
DROP TABLE IF EXISTS reintegro_de_proveedor;
DROP FUNCTION IF EXISTS reintegro_de_proveedor_verificar_medios();
DROP FUNCTION IF EXISTS medio_de_reintegro_en_la_transaccion_del_reintegro();
DROP FUNCTION IF EXISTS reintegro_de_proveedor_valido();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0136_reintegro_de_proveedor.sql';
  END IF;
END
$$;
