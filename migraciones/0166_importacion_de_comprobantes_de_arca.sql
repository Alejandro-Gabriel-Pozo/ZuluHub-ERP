-- 0166: lo que necesita el importador de comprobantes de ARCA (CVC-7b; brief PR-CVC-7 §3b, §6, §8 y §9b; DEC-CVC-024, DEC-CVC-025, DEC-CVC-032). Solo AGREGA columnas y una tabla, y RELAJA dos restricciones solo para lo que viene de ARCA;
-- ningún dato existente cambia ni se pierde, y todo lo que cumplía las restricciones anteriores cumple las nuevas.
--   1. `comprobante_de_venta_cargado`: siete columnas NUEVAS y NULAS (o con valor por defecto que no cambia lo cargado): `otros_tributos` (un importe único, tal como llega), `iva_calculado` (el IVA que calcula el sistema al importar, control),
--      `diferencia_de_cierre` y `diferencia_de_iva` (con signo; la base comprueba que sean exactamente lo que dicen las columnas de la misma fila, no la tolerancia), `diferencia_con_arca` (la marca «Diferencia con ARCA»: informa, no bloquea; la base NO la
--      deriva: depende de la tolerancia y de dos diferencias por alícuota que no se guardan, y la tolerancia vive en la aplicación, DEC-CVC-024), `reintegro`
--      (solo la factura T: el IVA devuelto al turista, derivado del archivo; una sola fuente, por eso NO hay una columna «derivado») y `receptor_tipo_documento` (el código de ARCA: CUIT 80, CUIL 86, CDI 87, pasaporte 94, DNI 96, sin identificar 99). Todas son de lo importado: con `origen = 'MANUAL'` quedan en NULL / false.
--   2. `importe_por_alicuota_de_venta_cargada`: `iva_calculado` por alícuota (nula).
--   3. `cvc_c_desglose_ck`: para `origen = 'MANUAL'` queda IGUAL que la dejó 0156; para `origen = 'ARCA'` el desglose tiene los cuatro importes o ninguno (un tique entra solo con el total) y NO se exige que el total sea la suma exacta: ARCA informa lo que
--      informa (la suma exacta de lo manual no se toca) y el cierre contra el total vive en la aplicación, con su marca.
--   4. `cvc_c_nota_ck`: una nota de crédito exige factura asociada SALVO la que viene de ARCA y todavía no se completó o se anuló (el archivo no trae la factura que corrige; la persona la elige en «Completar»).
--   5. `lote_de_importacion` (NUEVA, solo inserción, con RLS): UN lote = las filas de UN punto de venta de una importación. Su clave primaria (empresa, importación, punto) es la idempotencia y la concurrencia: confirmar dos veces el mismo lote, o dos personas
--      a la vez, deja UN solo registro; el que pierde lee el resultado del otro. Guarda cuántas filas entraron y cuántas ya estaban, y quién y cuándo. Sin datos de clientes.
-- Lo que NO hace: no guarda el archivo (solo su sha256, que ya estaba en `importacion_de_comprobantes`), no guarda las filas de la vista previa (la confirmación vuelve a leer el archivo y comprueba su sha256), no toca permisos, políticas ni disparadores
-- de lo existente (los disparadores de inmutabilidad ya cubren las columnas nuevas: no cambian después de entrar).
-- Reversión: migraciones/reversiones/0166_revertir_importacion_de_comprobantes_de_arca.sql (frena si hay datos importados o lotes).
-- DEPENDE de 0154, 0156, 0157 y 0158.

DO $$
BEGIN
  IF to_regclass('public.comprobante_de_venta_cargado') IS NULL OR to_regclass('public.importe_por_alicuota_de_venta_cargada') IS NULL
     OR to_regclass('public.importacion_de_comprobantes') IS NULL OR to_regclass('public.punto_de_venta_externo') IS NULL
     OR to_regprocedure('public.solo_insercion()') IS NULL OR to_regprocedure('public.empresa_operable(uuid)') IS NULL OR to_regprocedure('public.app_persona_id()') IS NULL THEN
    RAISE EXCEPTION 'la importación de ARCA requiere 0154 aplicada antes' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cvc_c_factura_sin_asociada_ck' AND pg_get_constraintdef(oid) LIKE '%TIQUE%')
     OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cvc_c_clase_ck' AND pg_get_constraintdef(oid) LIKE '%TIQUE%') THEN
    RAISE EXCEPTION 'la importación de ARCA requiere 0158 aplicada antes' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'comprobante_de_venta_cargado' AND column_name = 'iva_calculado')
     OR to_regclass('public.lote_de_importacion') IS NOT NULL THEN
    RAISE EXCEPTION 'la importación de ARCA nace en 0166: alguna de sus columnas o su tabla ya existe (alguien la creó a mano)' USING ERRCODE = '55000';
  END IF;
END
$$;

-- 1. Columnas del comprobante importado (todas nulas o con un valor por defecto que no cambia lo cargado a mano).
ALTER TABLE comprobante_de_venta_cargado
  ADD COLUMN otros_tributos numeric(18,2) CONSTRAINT cvc_c_otros_tributos_ck CHECK (otros_tributos IS NULL OR (otros_tributos >= 0 AND otros_tributos < 10000000000000000)),
  ADD COLUMN iva_calculado numeric(18,2) CONSTRAINT cvc_c_iva_calculado_ck CHECK (iva_calculado IS NULL OR (iva_calculado >= 0 AND iva_calculado < 10000000000000000)),
  ADD COLUMN diferencia_de_cierre numeric(18,2) CONSTRAINT cvc_c_dif_cierre_ck CHECK (diferencia_de_cierre IS NULL OR abs(diferencia_de_cierre) < 10000000000000000),
  ADD COLUMN diferencia_de_iva numeric(18,2) CONSTRAINT cvc_c_dif_iva_ck CHECK (diferencia_de_iva IS NULL OR abs(diferencia_de_iva) < 10000000000000000),
  ADD COLUMN diferencia_con_arca boolean NOT NULL DEFAULT false,
  ADD COLUMN reintegro numeric(18,2) CONSTRAINT cvc_c_reintegro_ck CHECK (reintegro IS NULL OR (reintegro > 0 AND reintegro < 10000000000000000)),
  ADD COLUMN receptor_tipo_documento smallint CONSTRAINT cvc_c_tipo_documento_ck CHECK (receptor_tipo_documento IS NULL OR receptor_tipo_documento IN (80, 86, 87, 94, 96, 99));

-- Solo lo que viene de ARCA lleva estas columnas; el reintegro es solo de la factura T; el tipo de documento necesita un documento.
ALTER TABLE comprobante_de_venta_cargado ADD CONSTRAINT cvc_c_importado_ck CHECK (
  origen = 'ARCA'
  OR (otros_tributos IS NULL AND iva_calculado IS NULL AND diferencia_de_cierre IS NULL AND diferencia_de_iva IS NULL AND NOT diferencia_con_arca
      AND reintegro IS NULL AND receptor_tipo_documento IS NULL));
ALTER TABLE comprobante_de_venta_cargado ADD CONSTRAINT cvc_c_reintegro_forma_ck CHECK (reintegro IS NULL OR tipo = 'FACTURA_T');
ALTER TABLE comprobante_de_venta_cargado ADD CONSTRAINT cvc_c_tipo_documento_forma_ck CHECK (receptor_tipo_documento IS NULL OR receptor_documento IS NOT NULL);

-- Las dos diferencias con signo son exactamente lo que dicen las columnas de la MISMA fila (una diferencia que no cierra con el comprobante es un dato mal guardado): el cierre es la suma de las partes (más otros tributos) menos el reintegro menos el
-- total; el del IVA, el que informa ARCA menos el que calcula el sistema. Un tique que entra solo con el total (sin desglose) tiene diferencias en cero. Si la diferencia está, el desglose que la explica está (las comparaciones de no-nulos van explícitas: una parte nula haría que el CHECK pasara por NULL). La tolerancia NO está acá (DEC-CVC-024).
ALTER TABLE comprobante_de_venta_cargado ADD CONSTRAINT cvc_c_dif_cierre_forma_ck CHECK (
  diferencia_de_cierre IS NULL
  OR (neto_gravado IS NULL AND diferencia_de_cierre = 0)
  OR (neto_gravado IS NOT NULL AND no_gravado IS NOT NULL AND exento IS NOT NULL AND iva IS NOT NULL AND total IS NOT NULL
      AND diferencia_de_cierre = neto_gravado + no_gravado + exento + COALESCE(otros_tributos, 0) + iva - COALESCE(reintegro, 0) - total));
ALTER TABLE comprobante_de_venta_cargado ADD CONSTRAINT cvc_c_dif_iva_forma_ck CHECK (
  diferencia_de_iva IS NULL
  OR (iva IS NULL AND diferencia_de_iva = 0)
  OR (iva IS NOT NULL AND iva_calculado IS NOT NULL AND diferencia_de_iva = iva - iva_calculado));

-- 2. IVA calculado por alícuota (control; el que entra al libro es el de ARCA hasta que el contador decida, P2).
ALTER TABLE importe_por_alicuota_de_venta_cargada
  ADD COLUMN iva_calculado numeric(18,2) CONSTRAINT ipavc_iva_calculado_ck CHECK (iva_calculado IS NULL OR (iva_calculado >= 0 AND iva_calculado < 10000000000000000));

-- 3. El desglose: lo manual igual que 0156; lo de ARCA, los cuatro importes o ninguno, sin exigir la suma exacta. Se saca y se crea VALIDADO en la misma transacción (la base nunca queda sin la restricción).
ALTER TABLE comprobante_de_venta_cargado DROP CONSTRAINT cvc_c_desglose_ck;
ALTER TABLE comprobante_de_venta_cargado ADD CONSTRAINT cvc_c_desglose_ck CHECK (
  (origen = 'MANUAL' AND (
     (estado IN ('PENDIENTE_DE_COMPLETAR', 'ANULADO') AND neto_gravado IS NULL AND no_gravado IS NULL AND exento IS NULL AND iva IS NULL)
     OR (estado <> 'PENDIENTE_DE_COMPLETAR' AND neto_gravado IS NOT NULL AND no_gravado IS NOT NULL AND exento IS NOT NULL AND iva IS NOT NULL AND total = neto_gravado + no_gravado + exento + iva)))
  OR (origen = 'ARCA' AND (
     (neto_gravado IS NULL AND no_gravado IS NULL AND exento IS NULL AND iva IS NULL)
     OR (neto_gravado IS NOT NULL AND no_gravado IS NOT NULL AND exento IS NOT NULL AND iva IS NOT NULL))));

-- 4. La nota de crédito de ARCA entra sin la factura que corrige y la elige la persona al completar.
ALTER TABLE comprobante_de_venta_cargado DROP CONSTRAINT cvc_c_nota_ck;
ALTER TABLE comprobante_de_venta_cargado ADD CONSTRAINT cvc_c_nota_ck CHECK (
  clase <> 'NOTA_DE_CREDITO' OR factura_asociada_id IS NOT NULL OR (origen = 'ARCA' AND estado IN ('PENDIENTE_DE_COMPLETAR', 'ANULADO')));

-- 5. El lote: las filas de UN punto de venta de una importación. Solo inserción; la clave primaria es la idempotencia.
CREATE TABLE lote_de_importacion (
  empresa_id uuid NOT NULL REFERENCES empresa (id),
  importacion_id uuid NOT NULL,
  punto_de_venta_externo_id uuid NOT NULL,
  sucursal_id uuid NOT NULL,
  cantidad_nuevas integer NOT NULL CONSTRAINT ldi_nuevas_ck CHECK (cantidad_nuevas >= 0),
  cantidad_ya_cargadas integer NOT NULL CONSTRAINT ldi_ya_ck CHECK (cantidad_ya_cargadas >= 0),
  confirmado_por uuid NOT NULL REFERENCES persona (id),
  confirmado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lote_de_importacion_pkey PRIMARY KEY (empresa_id, importacion_id, punto_de_venta_externo_id),
  CONSTRAINT ldi_importacion_fkey FOREIGN KEY (importacion_id, empresa_id) REFERENCES importacion_de_comprobantes (id, empresa_id),
  CONSTRAINT ldi_punto_fkey FOREIGN KEY (punto_de_venta_externo_id, empresa_id, sucursal_id) REFERENCES punto_de_venta_externo (id, empresa_id, sucursal_id)
);
CREATE TRIGGER ldi_solo_insercion BEFORE UPDATE OR DELETE ON lote_de_importacion FOR EACH ROW EXECUTE FUNCTION solo_insercion();
CREATE TRIGGER ldi_sin_truncate BEFORE TRUNCATE ON lote_de_importacion FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();

-- Privilegios y RLS, los de 0154: INSERT por columna, una política por comando, sin UPDATE ni DELETE.
REVOKE ALL ON lote_de_importacion FROM PUBLIC;
GRANT SELECT ON lote_de_importacion TO pedernal_app;
GRANT INSERT (empresa_id, importacion_id, punto_de_venta_externo_id, sucursal_id, cantidad_nuevas, cantidad_ya_cargadas, confirmado_por) ON lote_de_importacion TO pedernal_app;
GRANT INSERT (otros_tributos, iva_calculado, diferencia_de_cierre, diferencia_de_iva, diferencia_con_arca, reintegro, receptor_tipo_documento) ON comprobante_de_venta_cargado TO pedernal_app;
GRANT INSERT (iva_calculado) ON importe_por_alicuota_de_venta_cargada TO pedernal_app;
ALTER TABLE lote_de_importacion ENABLE ROW LEVEL SECURITY;
ALTER TABLE lote_de_importacion FORCE ROW LEVEL SECURITY;
CREATE POLICY lote_de_importacion_app_leer ON lote_de_importacion FOR SELECT TO pedernal_app USING (empresa_id = (SELECT app_empresa_id()));
CREATE POLICY lote_de_importacion_app_alta ON lote_de_importacion FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND confirmado_por = (SELECT app_persona_id()));
