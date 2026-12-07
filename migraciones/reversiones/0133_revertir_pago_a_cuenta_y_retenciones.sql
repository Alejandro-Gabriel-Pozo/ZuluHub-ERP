-- 0133_revertir_pago_a_cuenta_y_retenciones: deshace 0133_pago_a_cuenta_y_retenciones (borra las cuatro tablas y sus funciones).
--
-- NO se puede deshacer con filas guardadas: FRENA si hay alguna en cualquiera de las cuatro tablas (borrarlas sería perder pagos a proveedores, sus retenciones, los datos de sus certificados y quién los cargó). Hay que avisar al
-- dueño antes: los asientos del libro de saldos que esos pagos dejaron NO se tocan acá (quedarían sin su pago de origen). Sin filas no se pierde nada.
--
-- Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola transacción y con el rol dueño de la base (que evade RLS, o el conteo no
-- vería nada):
--
--     BEGIN;
--     \i migraciones/reversiones/0133_revertir_pago_a_cuenta_y_retenciones.sql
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
  IF to_regclass('public.pago_a_proveedor') IS NOT NULL THEN
    v_filas := v_filas + (SELECT count(*) FROM public.pago_a_proveedor);
  END IF;
  IF to_regclass('public.medio_de_pago_a_proveedor') IS NOT NULL THEN
    v_filas := v_filas + (SELECT count(*) FROM public.medio_de_pago_a_proveedor);
  END IF;
  IF to_regclass('public.retencion_de_pago') IS NOT NULL THEN
    v_filas := v_filas + (SELECT count(*) FROM public.retencion_de_pago);
  END IF;
  IF to_regclass('public.dato_de_retencion') IS NOT NULL THEN
    v_filas := v_filas + (SELECT count(*) FROM public.dato_de_retencion);
  END IF;
  IF v_filas > 0 THEN
    RAISE EXCEPTION 'hay % filas de pagos a cuenta, retenciones y datos de certificados guardadas: no se revierte 0133 sin avisar al dueño (se perderían pagos y retenciones)', v_filas
      USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TABLE IF EXISTS dato_de_retencion;
DROP TABLE IF EXISTS retencion_de_pago;
DROP TABLE IF EXISTS medio_de_pago_a_proveedor;
DROP TABLE IF EXISTS pago_a_proveedor;
DROP FUNCTION IF EXISTS dato_de_retencion_valido();
DROP FUNCTION IF EXISTS retencion_de_pago_valida();
DROP FUNCTION IF EXISTS pago_a_proveedor_verificar_medios();
DROP FUNCTION IF EXISTS medio_de_pago_a_proveedor_en_la_transaccion_del_pago();
DROP FUNCTION IF EXISTS pago_a_proveedor_valido();
DROP FUNCTION IF EXISTS pago_a_cuenta_hoy(uuid);

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0133_pago_a_cuenta_y_retenciones.sql';
  END IF;
END
$$;
