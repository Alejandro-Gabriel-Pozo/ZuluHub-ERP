-- 0333_revertir_datos_fiscales_sin_confirmar: deshace 0333_datos_fiscales_sin_confirmar.
--
-- NO se puede deshacer con datos guardados: FRENA (55000) si algún comprobante quedó marcado. Hay que AVISAR AL DUEÑO antes. Se corre a mano, revisado, en UNA transacción, con el rol dueño de la base.
-- Solo borra su propia fila del registro `migracion`. Se puede repetir sin que cambie nada.

DO $$
DECLARE
  v_guardados bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión se corre con el rol dueño de la base (sin él no se pueden contar las filas)' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'comprobante_de_proveedor' AND column_name = 'datos_fiscales_sin_confirmar') THEN
    EXECUTE 'SELECT count(*) FROM public.comprobante_de_proveedor WHERE datos_fiscales_sin_confirmar' INTO v_guardados;
    IF v_guardados > 0 THEN
      RAISE EXCEPTION 'hay % comprobantes con datos fiscales sin confirmar: no se revierte 0333 sin avisar al dueño', v_guardados USING ERRCODE = '55000';
    END IF;
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION compras_diferencia_fija_la_base() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_iva numeric;
  v_credito numeric;
  v_base text;
BEGIN
  SELECT c.iva, c.credito_fiscal_computable INTO v_iva, v_credito FROM public.comprobante_de_proveedor c WHERE c.id = NEW.comprobante_id AND c.empresa_id = NEW.empresa_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'la factura de la diferencia no existe' USING ERRCODE = '23503', CONSTRAINT = 'diferencia_comprobante_fkey';
  END IF;
  v_base := CASE WHEN v_iva > 0 AND v_credito = 0 THEN 'TOTAL' ELSE 'NETO' END;
  IF NEW.base_de_comparacion IS NOT NULL AND NEW.base_de_comparacion <> v_base THEN
    RAISE EXCEPTION 'la base de comparación la fija la base de datos desde la factura de origen' USING ERRCODE = '23514', CONSTRAINT = 'diferencia_base_ck';
  END IF;
  NEW.base_de_comparacion := v_base;
  RETURN NEW;
END
$$;

ALTER TABLE public.comprobante_de_proveedor DROP COLUMN IF EXISTS datos_fiscales_sin_confirmar;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0333_datos_fiscales_sin_confirmar.sql';
  END IF;
END
$$;
