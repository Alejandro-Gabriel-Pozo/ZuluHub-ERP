-- 0144_revertir_reintegro_de_proveedor_en_efectivo: deshace 0144_reintegro_de_proveedor_en_efectivo (vuelve a prohibir el efectivo en `medio_de_reintegro`).
--
-- NO se puede deshacer con filas de efectivo guardadas: FRENA si hay alguna con `medio = 'EFECTIVO'` (restaurar el CHECK viejo fallaría con ellas, y borrarlas sería perder reintegros y dónde entró su plata). Hay que avisar al dueño antes: esos reintegros
-- tienen además su ingreso en la caja, que esta reversión NO toca. Sin filas de efectivo no se pierde nada, y el resto de los reintegros (con otros medios) queda como está.
--
-- Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola transacción y con el rol dueño de la base (que evade RLS, o el conteo no
-- vería nada):
--
--     BEGIN;
--     \i migraciones/reversiones/0144_revertir_reintegro_de_proveedor_en_efectivo.sql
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
  IF to_regclass('public.medio_de_reintegro') IS NULL THEN
    RAISE EXCEPTION 'no existe medio_de_reintegro: 0136 no está aplicada, no hay nada que revertir acá' USING ERRCODE = '55000';
  END IF;
  v_filas := (SELECT count(*) FROM public.medio_de_reintegro WHERE medio = 'EFECTIVO');
  IF v_filas > 0 THEN
    RAISE EXCEPTION 'hay % líneas de reintegros de proveedores en efectivo guardadas: no se revierte 0144 sin avisar al dueño (se perdería dónde entró la plata)', v_filas
      USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE medio_de_reintegro DROP CONSTRAINT IF EXISTS medio_de_reintegro_medio_ck;
ALTER TABLE medio_de_reintegro
  ADD CONSTRAINT medio_de_reintegro_medio_ck CHECK (medio IN ('TARJETA_DEBITO', 'TARJETA_CREDITO', 'TRANSFERENCIA', 'QR', 'OTRO'));

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0144_reintegro_de_proveedor_en_efectivo.sql';
  END IF;
END
$$;
