-- 0147_comprobante_con_sucursal_de_carga: la sucursal DESDE LA QUE SE CARGÓ un comprobante de proveedor (AUD-AISL-1 / COM-07; DEC-COM-165, DEC-COM-166 y DEC-COM-167, CONFIRMADAS por el dueño el 05/12/2026).
-- Para qué: «quien cargó una factura sin recepción puede anularla mientras conserve alcance sobre la sucursal de la factura»; sin ese dato la factura no tiene sucursal (es de la empresa) y la regla no se puede aplicar.
--
-- QUÉ HACE (solo agrega): una columna NULLABLE `sucursal_de_carga_id` en `comprobante_de_proveedor`, con su clave foránea compuesta a `sucursal (id, empresa_id)` (la sucursal es de la MISMA empresa; con NULL la clave no se
-- comprueba) y el permiso de insertarla para el rol de la aplicación. NO toca ninguna fila: las facturas ya cargadas quedan en NULL y la regla las trata cerrando (solo quien tiene alcance sobre TODAS las sucursales las anula).
-- NO rellena hacia atrás (DEC-COM-167: hace falta la lista de facturas y el OK del dueño; es una pregunta futura, no de esta migración).
-- INMUTABLE después de insertar: el disparador `comprobante_estado` (0037, `compras_solo_cambia_estado`) solo deja cambiar estado, anulación, versión y fecha, y el rol de la aplicación solo puede hacer UPDATE de esas columnas. La
-- columna la llena el SERVIDOR con el alcance de quien carga; nunca viaja desde la pantalla.
-- Compatible hacia atrás: el código de antes no la nombra y sigue andando (queda NULL).
-- Reversión: `migraciones/reversiones/0147_revertir_comprobante_con_sucursal_de_carga.sql` (FRENA si alguna factura ya guardó su sucursal de carga: borrar la columna perdería ese dato).
-- DEPENDE de 0037 (`comprobante_de_proveedor`) y de la clave `sucursal (id, empresa_id)`; se comprueba al empezar. Probada por `test/integracion/compras-sucursal-de-carga-migracion.test.ts`.

DO $$
BEGIN
  IF to_regclass('public.comprobante_de_proveedor') IS NULL THEN
    RAISE EXCEPTION '0147 necesita 0037 aplicada antes' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'comprobante_de_proveedor' AND column_name = 'sucursal_de_carga_id'
  ) THEN
    RAISE EXCEPTION '0147: sucursal_de_carga_id ya existe; esta migración solo agrega objetos nuevos' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE comprobante_de_proveedor ADD COLUMN sucursal_de_carga_id uuid;
ALTER TABLE comprobante_de_proveedor
  ADD CONSTRAINT cp_sucursal_de_carga_fkey FOREIGN KEY (sucursal_de_carga_id, empresa_id) REFERENCES sucursal (id, empresa_id);

GRANT INSERT (sucursal_de_carga_id) ON comprobante_de_proveedor TO pedernal_app;
