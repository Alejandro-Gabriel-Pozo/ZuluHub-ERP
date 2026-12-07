-- 0137_condicion_de_iva_del_comprobante: guarda con qué condición de IVA de la empresa se calculó el crédito fiscal de un comprobante A y, si esa condición a la fecha del comprobante era distinta de la del período donde se imputa, el motivo (Compras, COM-03b;
-- decisión del dueño del 05/12/2026: el crédito se calcula con la condición A LA FECHA DEL COMPROBANTE y, si difiere de la del período, el servidor pide motivo y el comprobante entra en la lista de control; criterio por confirmar con el contador: NV contador).
-- ADITIVA: dos columnas nuevas, nulas, sin valor por defecto y sin reescribir la tabla; lo cargado antes queda en nulo y no se revalida (el código de antes las ignora). No cambia ni borra ningún dato.
--  * `condicion_de_iva_a_la_fecha`: la condición con que se calculó el crédito (solo en un comprobante A que discrimina IVA; nula en el resto y en todo lo cargado antes). Una de las tres condiciones de la empresa.
--  * `motivo_de_condicion_distinta`: el motivo, nulo salvo cuando hubo diferencia (1 a 500 caracteres, como los demás motivos del módulo). La base impide un motivo sin condición registrada; que una diferencia lleve motivo NO lo puede garantizar
--    la base (depende de los datos fiscales, que viven en otra tabla): lo garantiza el servidor en un solo lugar, y no se pone una restricción que obligue a lo ya cargado.
--  * Quién y cuándo = `registrado_por` y `registrado_en` de la misma fila (la tabla es de solo inserción salvo el estado y la anulación).
--  * PRIVILEGIOS MÍNIMOS: el rol de la aplicación puede ESCRIBIR las dos columnas al insertar (por columna, como 0037 y 0130); nada de UPDATE ni DELETE.
-- Reversión aparte y revisada: `migraciones/reversiones/0137_revertir_condicion_de_iva_del_comprobante.sql` (FRENA si hay condiciones o motivos guardados: borrarlos perdería con qué condición se calculó cada crédito y quién justificó el cambio).
-- DEPENDE de 0037 y de 0129 (la tabla del comprobante y su período); se comprueba al empezar.

DO $$
BEGIN
  IF to_regclass('public.comprobante_de_proveedor') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'comprobante_de_proveedor' AND column_name = 'periodo') THEN
    RAISE EXCEPTION '0137 necesita el comprobante del proveedor con su período (0129) aplicado antes' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'comprobante_de_proveedor' AND column_name IN ('condicion_de_iva_a_la_fecha', 'motivo_de_condicion_distinta')) THEN
    RAISE EXCEPTION '0137: condicion_de_iva_a_la_fecha o motivo_de_condicion_distinta ya existen; esta migración solo agrega objetos nuevos' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE comprobante_de_proveedor
  ADD COLUMN condicion_de_iva_a_la_fecha text
    CONSTRAINT cp_condicion_a_la_fecha_ck CHECK (condicion_de_iva_a_la_fecha IS NULL OR condicion_de_iva_a_la_fecha IN ('RESPONSABLE_INSCRIPTO', 'MONOTRIBUTO', 'EXENTO')),
  ADD COLUMN motivo_de_condicion_distinta text
    CONSTRAINT cp_motivo_condicion_ck CHECK (motivo_de_condicion_distinta IS NULL OR texto_de_catalogo_valido(motivo_de_condicion_distinta, 500))
    CONSTRAINT cp_motivo_condicion_hay_ck CHECK (motivo_de_condicion_distinta IS NULL OR condicion_de_iva_a_la_fecha IS NOT NULL);

GRANT INSERT (condicion_de_iva_a_la_fecha, motivo_de_condicion_distinta) ON comprobante_de_proveedor TO pedernal_app;
