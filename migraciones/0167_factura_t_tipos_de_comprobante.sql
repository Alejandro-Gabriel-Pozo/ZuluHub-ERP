-- 0167: la base admite los tres tipos de la Factura T de ARCA (PR-FIS-T, T1; DEC-FIS-036): la factura T (195), la nota de débito T (196) y la nota de crédito T (197), con la letra «T». Solo RELAJA dos controles; no toca ninguna fila, ninguna
-- tabla ni ningún disparador, y NO habilita emitir nada: `fiscal` sigue emitiendo únicamente los nueve tipos de WSFE (la T falla cerrado con `TIPO_T_NO_EMITIBLE_AUN` en el dominio) hasta que se construya el adaptador de WSCT.
--   1. `comprobante_tipo_ck` (tipo del comprobante emitido): admite también 'FACTURA_T', 'NOTA_DEBITO_T' y 'NOTA_CREDITO_T'.
--   2. `serie_tipo_ck` (tipo de la serie de numeración): ídem. El brief de diseño solo nombra el control del comprobante; la serie lleva su propio control y, sin relajarlo, la T no tendría numeración el día que se emita (el brief
--      pasó por alto este control: se avisa a Padre en el PR).
-- Lo que NO hace falta tocar: `comprobante_clase_tipo_ck` (tipo = clase || '_' || última letra) ya vale para la «T» sin cambios (FACTURA_T = 'FACTURA' || '_' || 'T'); el brief lo daba por relajado y no lo está porque no hace falta. Los disparadores
-- de nota asociada comparan la ÚLTIMA LETRA de la nota con la de su factura (una nota T solo ajusta una T), que es la regla correcta también para la T; los controles de letra C no alcanzan a la T.
-- Reglas (las de 0037/0154/0158): cada cambio quita y vuelve a agregar su restricción en la misma transacción de la migración (sin ventana sin control); validadas contra las filas existentes (todas cumplen: solo se agregan valores).
-- Reversión: migraciones/reversiones/0167_revertir_factura_t_tipos_de_comprobante.sql (frena si ya hay filas con los tipos nuevos).
-- DEPENDE de 0006 (serie) y 0009 (comprobante). NO depende de las migraciones en vuelo 0164 a 0166.

DO $$
BEGIN
  IF to_regclass('public.comprobante') IS NULL OR to_regclass('public.serie_comprobante') IS NULL THEN
    RAISE EXCEPTION 'los tipos de la factura T requieren 0006 y 0009 aplicadas antes' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'comprobante_tipo_ck' AND pg_get_constraintdef(oid) LIKE '%FACTURA_T%') THEN
    RAISE EXCEPTION 'comprobante_tipo_ck ya admite la factura T: la migración 0167 no se repite' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE comprobante DROP CONSTRAINT comprobante_tipo_ck;
ALTER TABLE comprobante ADD CONSTRAINT comprobante_tipo_ck CHECK (tipo_comprobante IN (
  'FACTURA_A', 'FACTURA_B', 'FACTURA_C', 'NOTA_DEBITO_A', 'NOTA_DEBITO_B', 'NOTA_DEBITO_C',
  'NOTA_CREDITO_A', 'NOTA_CREDITO_B', 'NOTA_CREDITO_C', 'FACTURA_T', 'NOTA_DEBITO_T', 'NOTA_CREDITO_T'));

ALTER TABLE serie_comprobante DROP CONSTRAINT serie_tipo_ck;
ALTER TABLE serie_comprobante ADD CONSTRAINT serie_tipo_ck CHECK (tipo_comprobante IN (
  'FACTURA_A', 'FACTURA_B', 'FACTURA_C', 'NOTA_DEBITO_A', 'NOTA_DEBITO_B', 'NOTA_DEBITO_C',
  'NOTA_CREDITO_A', 'NOTA_CREDITO_B', 'NOTA_CREDITO_C', 'FACTURA_T', 'NOTA_DEBITO_T', 'NOTA_CREDITO_T'));
