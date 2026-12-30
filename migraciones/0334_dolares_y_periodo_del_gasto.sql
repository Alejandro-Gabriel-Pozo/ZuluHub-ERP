-- 0334_dolares_y_periodo_del_gasto: (1) una factura en dólares se carga en pesos con su cotización y queda anotada la moneda, el total original y la cotización (dueño, 29/12, A-116 53; DEC-COM-274); (2) un gasto puede tener su
-- PERÍODO DEL GASTO, para los informes, distinto del período del IVA (A-117 56; DEC-COM-280).
-- ADITIVA: columnas nuevas nulas, sin reescribir la tabla; lo cargado antes queda igual y el código de antes las ignora. No cambia ni borra ningún dato. La deuda, el libro de IVA y el stock siguen en pesos.
--  * Las tres columnas de la moneda van juntas o ninguna.
--  * PRIVILEGIOS MÍNIMOS: la aplicación solo puede escribirlas al insertar; nada de UPDATE ni DELETE.
-- Reversión aparte: `migraciones/reversiones/0334_revertir_dolares_y_periodo_del_gasto.sql` (FRENA si hay datos que se perderían).

DO $$
BEGIN
  IF to_regclass('public.comprobante_de_proveedor') IS NULL THEN
    RAISE EXCEPTION '0334 necesita el comprobante del proveedor (0037) aplicado antes' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'comprobante_de_proveedor' AND column_name IN ('moneda_original', 'periodo_del_gasto')) THEN
    RAISE EXCEPTION '0334: las columnas ya existen; esta migración solo agrega objetos nuevos' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE comprobante_de_proveedor
  ADD COLUMN moneda_original text CONSTRAINT cp_moneda_original_ck CHECK (moneda_original = 'USD'),
  ADD COLUMN total_original numeric(18,2) CONSTRAINT cp_total_original_ck CHECK (total_original > 0 AND total_original < 10000000000000000),
  ADD COLUMN cotizacion numeric(18,6) CONSTRAINT cp_cotizacion_ck CHECK (cotizacion > 0 AND cotizacion < 1000000000000),
  ADD COLUMN periodo_del_gasto date CONSTRAINT cp_periodo_del_gasto_ck CHECK (periodo_del_gasto = date_trunc('month', periodo_del_gasto)::date),
  ADD CONSTRAINT cp_moneda_original_completa_ck CHECK ((moneda_original IS NULL) = (total_original IS NULL) AND (moneda_original IS NULL) = (cotizacion IS NULL));

GRANT INSERT (moneda_original, total_original, cotizacion, periodo_del_gasto) ON comprobante_de_proveedor TO pedernal_app;
