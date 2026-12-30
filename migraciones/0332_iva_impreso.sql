-- 0332_iva_impreso: se guarda el IVA tal como está impreso en el papel del proveedor (Compras; dueño, A-68 y A-116 52a: requisito antes de un cliente real). La deuda es el total del papel; si el impreso se aparta del calculado más que la
-- tolerancia, avisa, pide motivo y deja seguir.
-- ADITIVA: columnas nuevas nulas, sin reescribir datos; lo cargado antes queda igual (computable = su IVA) y el código de antes las ignora. No cambia ni borra ningún dato.
--  * `importe_por_alicuota.iva` pasa a ser el IVA DEL PAPEL (igual al calculado si no se escribió otro). `iva_computable`: el crédito computable de esa alícuota, con tope neto × alícuota (nulo = todo el IVA es computable).
--    `iva_no_computable`: el excedente, derivado por la base (nunca se escribe).
--  * `comprobante_de_proveedor.motivo_de_iva_impreso`: el motivo cuando el impreso queda fuera de la tolerancia. Que fuera de ella haya motivo lo garantiza el servidor en un solo lugar (la tolerancia es configurable).
--  * La base de comparación de una diferencia ya no rechaza una factura con crédito parcial (ahora es un caso normal): con crédito se compara el neto; sin crédito y con IVA, el total.
--  * PRIVILEGIOS MÍNIMOS: la aplicación solo puede escribir las dos columnas al insertar; nada de UPDATE ni DELETE (las tablas siguen siendo de solo inserción).
-- Reversión aparte: `migraciones/reversiones/0332_revertir_iva_impreso.sql` (FRENA si hay datos que se perderían).

DO $$
BEGIN
  IF to_regclass('public.importe_por_alicuota') IS NULL OR to_regprocedure('public.compras_diferencia_fija_la_base()') IS NULL THEN
    RAISE EXCEPTION '0332 necesita 0037 y 0146 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'importe_por_alicuota' AND column_name = 'iva_computable') THEN
    RAISE EXCEPTION '0332: iva_computable ya existe; esta migración solo agrega objetos nuevos' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE importe_por_alicuota
  ADD COLUMN iva_computable numeric(18,2)
    CONSTRAINT importe_por_alicuota_computable_ck CHECK (iva_computable >= 0 AND iva_computable <= iva),
  ADD COLUMN iva_no_computable numeric(18,2) GENERATED ALWAYS AS (iva - coalesce(iva_computable, iva)) STORED;

ALTER TABLE comprobante_de_proveedor
  ADD COLUMN motivo_de_iva_impreso text
    CONSTRAINT cp_motivo_iva_impreso_ck CHECK (motivo_de_iva_impreso IS NULL OR texto_de_catalogo_valido(motivo_de_iva_impreso, 500))
    CONSTRAINT cp_motivo_iva_impreso_hay_ck CHECK (motivo_de_iva_impreso IS NULL OR iva > 0);

GRANT INSERT (iva_computable) ON importe_por_alicuota TO pedernal_app;
GRANT INSERT (motivo_de_iva_impreso) ON comprobante_de_proveedor TO pedernal_app;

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
