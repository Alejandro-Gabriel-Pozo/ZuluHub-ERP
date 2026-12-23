-- 0235_regla_de_reparto: con qué regla de centavos se reparte un gasto entre sucursales (DEC-COM-218). 1 = la anterior (todo el sobrante a la primera del orden fijo); 2 = mayor resto, después mayor importe, después orden fijo.
-- El informe por rubro, el detalle del gasto y el correo del pedido de pago RECALCULAN el reparto al leer: sin esta marca, cambiar la regla cambiaría centavos de gastos ya guardados.
-- ADITIVA: una columna por tabla, con valor por omisión constante (no reescribe filas ni dispara disparadores). Todo lo existente, y lo que escriba la versión anterior de la aplicación, queda en 1. Ningún importe cambia.
-- Reversión: `migraciones/reversiones/0235_revertir_regla_de_reparto.sql` (FRENA si ya hay filas en 2). DEPENDE de 0037 y 0132.

DO $$
BEGIN
  IF to_regclass('public.comprobante_de_proveedor') IS NULL OR to_regclass('public.ajuste_de_imputacion') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pedernal_app') THEN
    RAISE EXCEPTION '0235 necesita 0037 y 0132 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_attribute WHERE attname = 'regla_de_reparto' AND NOT attisdropped
              AND attrelid IN ('public.comprobante_de_proveedor'::regclass, 'public.ajuste_de_imputacion'::regclass)) THEN
    RAISE EXCEPTION '0235 ya está aplicada' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE comprobante_de_proveedor
  ADD COLUMN regla_de_reparto smallint NOT NULL DEFAULT 1
  CONSTRAINT cp_regla_de_reparto_ck CHECK (regla_de_reparto IN (1, 2));
ALTER TABLE ajuste_de_imputacion
  ADD COLUMN regla_de_reparto smallint NOT NULL DEFAULT 1
  CONSTRAINT ajuste_regla_de_reparto_ck CHECK (regla_de_reparto IN (1, 2));

-- Solo alta: la regla se fija al registrar y no se cambia (no hay UPDATE de esta columna para nadie de la aplicación).
GRANT INSERT (regla_de_reparto) ON comprobante_de_proveedor TO pedernal_app;
GRANT INSERT (regla_de_reparto) ON ajuste_de_imputacion TO pedernal_app;
