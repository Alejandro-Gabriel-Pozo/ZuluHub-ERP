-- 0335_revertir_confirmacion_de_datos_fiscales: deshace 0335_confirmacion_de_datos_fiscales.
--
-- NO se puede deshacer con datos guardados: FRENA (55000) si hay alguna confirmación (se perdería quién confirmó y qué crédito). Hay que AVISAR AL DUEÑO antes. Se corre a mano, revisado, en UNA transacción,
-- con el rol dueño de la base. Solo borra su propia fila del registro `migracion`. Se puede repetir sin que cambie nada.

DO $$
DECLARE
  v_guardados bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión se corre con el rol dueño de la base (sin él no se pueden contar las filas)' USING ERRCODE = '42501';
  END IF;
  IF to_regclass('public.confirmacion_fiscal_de_comprobante') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM public.confirmacion_fiscal_de_comprobante' INTO v_guardados;
    IF v_guardados > 0 THEN
      RAISE EXCEPTION 'hay % confirmaciones fiscales guardadas: no se revierte 0335 sin avisar al dueño', v_guardados USING ERRCODE = '55000';
    END IF;
  END IF;
END
$$;

DROP TABLE IF EXISTS public.confirmacion_fiscal_de_comprobante;
DROP FUNCTION IF EXISTS public.confirmacion_fiscal_valida();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0335_confirmacion_de_datos_fiscales.sql';
  END IF;
END
$$;
