-- 0333_datos_fiscales_sin_confirmar: una factura sin datos fiscales confirmados de la empresa se carga MARCADA «Datos fiscales sin confirmar» y su IVA no suma crédito fiscal (dueño, 29/12, A-116 50; DEC-COM-272). Antes se rechazaba.
-- ADITIVA: una columna con valor por defecto constante (no reescribe la tabla); lo cargado antes queda en falso. No cambia ni borra ningún dato.
--  * La marca solo se escribe al insertar (GRANT por columna); nada de UPDATE ni DELETE. Una marcada no tiene crédito fiscal: la base lo impide.
--  * La base de comparación de una diferencia: el IVA fue costo (TOTAL) solo si no hay crédito Y los datos estaban confirmados; con los datos sin confirmar el IVA no entra al costo (SUPUESTO, DEC-COM-291) y se compara el neto.
-- Reversión aparte: `migraciones/reversiones/0333_revertir_datos_fiscales_sin_confirmar.sql` (FRENA si hay comprobantes marcados).

DO $$
BEGIN
  IF to_regprocedure('public.compras_diferencia_fija_la_base()') IS NULL THEN
    RAISE EXCEPTION '0333 necesita 0146 aplicada antes' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'comprobante_de_proveedor' AND column_name = 'datos_fiscales_sin_confirmar') THEN
    RAISE EXCEPTION '0333: datos_fiscales_sin_confirmar ya existe; esta migración solo agrega objetos nuevos' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE comprobante_de_proveedor
  ADD COLUMN datos_fiscales_sin_confirmar boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT cp_sin_confirmar_sin_credito_ck CHECK (NOT datos_fiscales_sin_confirmar OR credito_fiscal_computable = 0);

GRANT INSERT (datos_fiscales_sin_confirmar) ON comprobante_de_proveedor TO pedernal_app;

CREATE OR REPLACE FUNCTION compras_diferencia_fija_la_base() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
DECLARE
  v_iva numeric;
  v_credito numeric;
  v_base text;
  v_sin_confirmar boolean;
BEGIN
  SELECT c.iva, c.credito_fiscal_computable, c.datos_fiscales_sin_confirmar INTO v_iva, v_credito, v_sin_confirmar FROM public.comprobante_de_proveedor c WHERE c.id = NEW.comprobante_id AND c.empresa_id = NEW.empresa_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'la factura de la diferencia no existe' USING ERRCODE = '23503', CONSTRAINT = 'diferencia_comprobante_fkey';
  END IF;
  v_base := CASE WHEN v_iva > 0 AND v_credito = 0 AND NOT v_sin_confirmar THEN 'TOTAL' ELSE 'NETO' END;
  IF NEW.base_de_comparacion IS NOT NULL AND NEW.base_de_comparacion <> v_base THEN
    RAISE EXCEPTION 'la base de comparación la fija la base de datos desde la factura de origen' USING ERRCODE = '23514', CONSTRAINT = 'diferencia_base_ck';
  END IF;
  NEW.base_de_comparacion := v_base;
  RETURN NEW;
END
$$;
