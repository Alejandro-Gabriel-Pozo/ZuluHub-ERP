-- 0169_familia_con_mayor_precio_primero: FAM orden de los vinos (dueño, 11/12/2026, «Sí, aprobado, empezá por la 1»): cada familia puede pedir que sus productos salgan «Mayor precio primero» en la carta pública y en el POS.
-- Es un interruptor por familia. Apagado (el valor de TODAS las familias que ya existen) rige el orden de siempre, el de alta en la familia: esta migración NO cambia ninguna familia existente.
-- QUÉ HACE: agrega a `familia_de_producto` UNA columna `mayor_precio_primero boolean NOT NULL DEFAULT false` (un valor constante: no reescribe la tabla); da a la aplicación el UPDATE de ESA columna (el alta
-- no la elige: nace apagada, no hace falta INSERT) y al rol público de la carta (`pedernal_publico`) el SELECT de ESA columna y nada más. No copia ni cambia filas ni toca políticas. El disparador
-- `familia_de_producto_version` (0079) ya sube la versión y la fecha con cualquier UPDATE: el control de versión de la familia cubre este cambio sin código nuevo en la base.
-- Solo AGREGA (aditiva). Reversión: `migraciones/reversiones/0169_revertir_familia_con_mayor_precio_primero.sql` (FRENA si alguna familia lo tiene encendido: se perdería lo que eligió una persona).
-- DEPENDE de 0079 (`familia_de_producto`); se comprueba al empezar. Probada por `test/integracion/familias-mayor-precio-primero-migracion.test.ts`.

DO $$
BEGIN
  IF to_regclass('public.familia_de_producto') IS NULL THEN
    RAISE EXCEPTION 'el orden por mayor precio de la familia requiere 0079 aplicada antes' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = 'public' AND table_name = 'familia_de_producto' AND column_name = 'mayor_precio_primero') THEN
    RAISE EXCEPTION '0169 ya está aplicada (familia_de_producto ya tiene mayor_precio_primero)' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE familia_de_producto
  ADD COLUMN mayor_precio_primero boolean NOT NULL DEFAULT false;

GRANT UPDATE (mayor_precio_primero) ON familia_de_producto TO pedernal_app;
GRANT SELECT (mayor_precio_primero) ON familia_de_producto TO pedernal_publico;
