-- 0158: tres tipos más de comprobante de venta cargado (CVC-0a; DEC-CVC-030): el tique factura A (código 81 de ARCA), el tique (83) y la factura T (195). Solo RELAJA cuatro controles de 0154 y uno de ellos se extiende (ver 3); no toca
-- ninguna fila ni ninguna tabla de fiscal.
--   1. `nipe_tipo_ck` (número inicial por punto y tipo) y `cvc_c_tipo_ck` (tipo del comprobante): admiten también 'TIQUE_FACTURA_A', 'TIQUE' y 'FACTURA_T'.
--   2. `cvc_c_clase_ck`: admite la clase 'TIQUE' (el 81 y el 83; el 195 es clase FACTURA, letra T).
--   3. `cvc_c_clase_tipo_ck` (la clase concuerda con el tipo): 'TIQUE' solo con 'TIQUE_FACTURA_A' o 'TIQUE'; 'FACTURA' sigue con todo tipo que empiece con FACTURA_ (incluye FACTURA_T).
--   4. `cvc_c_factura_sin_asociada_ck`: un tique, como una factura, no lleva factura asociada (no admite notas ni «relacionado»).
-- Lo que NO hace: no permite cargar un tique ni una T a mano (la carga manual rechaza los tres tipos, lo decide el servidor: solo entran por el importador, CVC-7); no cambia ninguna regla de importes ni de fecha.
-- Reglas (las de 0037/0154): cada cambio quita y vuelve a agregar su restricción en UNA sentencia de la transacción de la migración (sin ventana sin control); validadas contra las filas que existen (todas cumplen: solo se agregan valores).
-- Reversión: migraciones/reversiones/0158_revertir_tiques_y_factura_t_de_venta_cargada.sql (frena si ya hay filas con los tipos nuevos).
-- DEPENDE de 0154.

DO $$
BEGIN
  IF to_regclass('public.comprobante_de_venta_cargado') IS NULL OR to_regclass('public.numero_inicial_de_punto_externo') IS NULL THEN
    RAISE EXCEPTION 'los tiques y la factura T requieren 0154 aplicada antes' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cvc_c_tipo_ck' AND pg_get_constraintdef(oid) LIKE '%TIQUE%') THEN
    RAISE EXCEPTION 'cvc_c_tipo_ck ya admite los tiques: la migración 0158 no se repite' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE numero_inicial_de_punto_externo DROP CONSTRAINT nipe_tipo_ck;
ALTER TABLE numero_inicial_de_punto_externo ADD CONSTRAINT nipe_tipo_ck CHECK (tipo IN ('FACTURA_A', 'FACTURA_B', 'FACTURA_C', 'NOTA_DEBITO_A', 'NOTA_DEBITO_B',
  'NOTA_DEBITO_C', 'NOTA_CREDITO_A', 'NOTA_CREDITO_B', 'NOTA_CREDITO_C', 'TIQUE_FACTURA_A', 'TIQUE', 'FACTURA_T'));

ALTER TABLE comprobante_de_venta_cargado DROP CONSTRAINT cvc_c_clase_ck;
ALTER TABLE comprobante_de_venta_cargado ADD CONSTRAINT cvc_c_clase_ck CHECK (clase IN ('FACTURA', 'NOTA_DE_DEBITO', 'NOTA_DE_CREDITO', 'TIQUE'));
ALTER TABLE comprobante_de_venta_cargado DROP CONSTRAINT cvc_c_tipo_ck;
ALTER TABLE comprobante_de_venta_cargado ADD CONSTRAINT cvc_c_tipo_ck CHECK (tipo IN ('FACTURA_A', 'FACTURA_B', 'FACTURA_C', 'NOTA_DEBITO_A', 'NOTA_DEBITO_B',
  'NOTA_DEBITO_C', 'NOTA_CREDITO_A', 'NOTA_CREDITO_B', 'NOTA_CREDITO_C', 'TIQUE_FACTURA_A', 'TIQUE', 'FACTURA_T'));
ALTER TABLE comprobante_de_venta_cargado DROP CONSTRAINT cvc_c_clase_tipo_ck;
ALTER TABLE comprobante_de_venta_cargado ADD CONSTRAINT cvc_c_clase_tipo_ck CHECK ((clase = 'FACTURA' AND tipo LIKE 'FACTURA\_%') OR (clase = 'NOTA_DE_DEBITO' AND tipo LIKE 'NOTA\_DEBITO\_%')
  OR (clase = 'NOTA_DE_CREDITO' AND tipo LIKE 'NOTA\_CREDITO\_%') OR (clase = 'TIQUE' AND tipo IN ('TIQUE_FACTURA_A', 'TIQUE')));
ALTER TABLE comprobante_de_venta_cargado DROP CONSTRAINT cvc_c_factura_sin_asociada_ck;
ALTER TABLE comprobante_de_venta_cargado ADD CONSTRAINT cvc_c_factura_sin_asociada_ck CHECK (clase NOT IN ('FACTURA', 'TIQUE') OR factura_asociada_id IS NULL);
