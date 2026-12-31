-- 0362_claves_de_interruptor_de_caja_y_facturacion: dos claves más en la lista cerrada de `interruptor_de_empresa` (0322):
--  * `conteo_ciego` (DEC-AUD-015: arqueo ciego configurable por empresa). Sin fila vale apagado.
--  * `facturar_antes_de_cobrar` (DEC-FIS-097: el gerente la apaga desde su configuración). Sin fila vale encendido; el plan sigue siendo el tope.
-- No toca datos ni tablas: reemplaza la política de alta. Los valores por defecto los declara el código.
--  * Reversión: `migraciones/reversiones/0362_revertir_claves_de_interruptor_de_caja_y_facturacion.sql`. FRENA (55000) si alguna empresa ya cambió una clave que no sea la de 0322.

DROP POLICY interruptor_de_empresa_app_alta ON interruptor_de_empresa;
CREATE POLICY interruptor_de_empresa_app_alta ON interruptor_de_empresa FOR INSERT TO pedernal_app
  WITH CHECK (empresa_id = (SELECT app_empresa_id()) AND empresa_operable(empresa_id) AND clave IN ('cobro_de_senas', 'conteo_ciego', 'facturar_antes_de_cobrar'));
