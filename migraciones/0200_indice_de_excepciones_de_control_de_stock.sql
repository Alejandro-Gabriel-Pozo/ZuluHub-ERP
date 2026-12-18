-- 0200_indice_de_excepciones_de_control_de_stock: un índice PARCIAL sobre `auditoria_empresa` para el reporte diario de excepciones de stock
-- (stock en negativo que el control `stock.existencia_negativa` permitió o la persona confirmó; DEC-STK-025). Es ADITIVA pura: no toca ninguna
-- fila, columna, privilegio ni política, y no cambia ningún índice existente.
--
-- Por qué parcial: el reporte entra por `movimiento_de_stock` (fecha de negocio del día) y busca la auditoría `CONTROL_EXCEPCION` de cada movimiento
-- por (`empresa_id`, `entidad_id`). Con el btree común `auditoria_empresa_ix (empresa_id, id)` habría que recorrer toda la auditoría de la empresa,
-- que crece para siempre; el parcial solo indexa las excepciones de control (pocas) y se mantiene barato en cada alta.
--
-- Su reversión es un script aparte, revisado: `migraciones/reversiones/0200_revertir_indice_de_excepciones_de_control_de_stock.sql` (un DROP INDEX;
-- no pierde datos). Si el índice faltara, el reporte sigue funcionando (más lento): el código no lo exige.
CREATE INDEX auditoria_empresa_control_excepcion_ix
  ON auditoria_empresa (empresa_id, entidad_id)
  WHERE accion = 'CONTROL_EXCEPCION';
