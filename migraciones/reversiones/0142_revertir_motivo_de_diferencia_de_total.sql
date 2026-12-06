-- 0142_revertir_motivo_de_diferencia_de_total: deshace 0142_motivo_de_diferencia_de_total (borra la columna del motivo de la diferencia entre el total del papel y el calculado).
--
-- NO se puede deshacer con datos guardados: FRENA (55000, sin confirmación que lo salte) si algún comprobante tiene guardado el motivo: borrarlo perdería quién justificó cada diferencia fuera del tope y por qué.
-- Hay que AVISAR AL DUEÑO antes. Si ninguna fila lo tiene, no se pierde nada.
--
-- Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola transacción y con el rol dueño de la base (que evade RLS, o el conteo no
-- vería nada):
--
--     BEGIN;
--     \i migraciones/reversiones/0142_revertir_motivo_de_diferencia_de_total.sql
--     COMMIT;
--
-- Solo borra su propia fila del registro `migracion`, para poder volver a aplicarla. Se puede repetir sin que cambie nada.

DO $$
DECLARE
  v_guardados bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión se corre con el rol dueño de la base (sin él no se pueden contar las filas)' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'comprobante_de_proveedor' AND column_name = 'motivo_de_diferencia_de_total') THEN
    EXECUTE 'SELECT count(*) FROM public.comprobante_de_proveedor WHERE motivo_de_diferencia_de_total IS NOT NULL' INTO v_guardados;
    IF v_guardados > 0 THEN
      RAISE EXCEPTION 'hay % comprobantes con el motivo de la diferencia guardado: no se revierte 0142 sin avisar al dueño (se perdería quién justificó cada diferencia fuera del tope)', v_guardados
        USING ERRCODE = '55000';
    END IF;
  END IF;
END
$$;

ALTER TABLE public.comprobante_de_proveedor
  DROP COLUMN IF EXISTS motivo_de_diferencia_de_total;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0142_motivo_de_diferencia_de_total.sql';
  END IF;
END
$$;
