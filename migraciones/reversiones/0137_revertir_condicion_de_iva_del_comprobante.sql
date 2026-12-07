-- 0137_revertir_condicion_de_iva_del_comprobante: deshace 0137_condicion_de_iva_del_comprobante (borra las dos columnas de la condición de IVA con que se calculó el crédito y del motivo del cambio de condición).
--
-- NO se puede deshacer con datos guardados: FRENA (55000, sin confirmación que lo salte) si algún comprobante tiene guardada la condición o el motivo: borrarlos perdería con qué condición se calculó cada crédito fiscal y quién justificó el cambio.
-- Hay que AVISAR AL DUEÑO antes. Si ninguna fila las tiene, no se pierde nada.
--
-- Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola transacción y con el rol dueño de la base (que evade RLS, o el conteo no
-- vería nada):
--
--     BEGIN;
--     \i migraciones/reversiones/0137_revertir_condicion_de_iva_del_comprobante.sql
--     COMMIT;
--
-- Solo borra su propia fila del registro `migracion`, para poder volver a aplicarla. Se puede repetir sin que cambie nada.

DO $$
DECLARE
  v_guardadas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión se corre con el rol dueño de la base (sin él no se pueden contar las filas)' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'comprobante_de_proveedor' AND column_name = 'condicion_de_iva_a_la_fecha') THEN
    EXECUTE 'SELECT count(*) FROM public.comprobante_de_proveedor WHERE condicion_de_iva_a_la_fecha IS NOT NULL OR motivo_de_condicion_distinta IS NOT NULL' INTO v_guardadas;
    IF v_guardadas > 0 THEN
      RAISE EXCEPTION 'hay % comprobantes con la condición de IVA o el motivo guardados: no se revierte 0137 sin avisar al dueño (se perdería con qué condición se calculó cada crédito y quién justificó el cambio)', v_guardadas
        USING ERRCODE = '55000';
    END IF;
  END IF;
END
$$;

ALTER TABLE public.comprobante_de_proveedor
  DROP COLUMN IF EXISTS motivo_de_condicion_distinta,
  DROP COLUMN IF EXISTS condicion_de_iva_a_la_fecha;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0137_condicion_de_iva_del_comprobante.sql';
  END IF;
END
$$;
