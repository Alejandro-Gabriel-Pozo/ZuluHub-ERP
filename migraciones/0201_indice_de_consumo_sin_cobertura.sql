-- 0201_indice_de_consumo_sin_cobertura: un índice PARCIAL sobre `auditoria_empresa` para el aviso «No descontó stock de …» al cobrar (DEC-STK-026): cada insumo de una opción que se vendió sin
-- artículo activo ni receta vigente deja una auditoría `CONSUMO_SIN_COBERTURA` (entidad = el ejemplar del ticket) en la misma transacción del cierre. Es ADITIVA pura: no toca ninguna fila,
-- columna, privilegio ni política, y no cambia ningún índice existente.
--
-- Por qué parcial: el aviso busca esas auditorías por (`empresa_id`, `entidad_id` = ejemplar). Con el btree común `auditoria_empresa_ix (empresa_id, id)` habría que recorrer toda la auditoría de
-- la empresa, que crece para siempre; el parcial solo indexa esas filas (pocas) y se mantiene barato en cada alta.
--
-- Su reversión es un script aparte, revisado: `migraciones/reversiones/0201_revertir_indice_de_consumo_sin_cobertura.sql` (un DROP INDEX y borra su fila del registro; no pierde datos). Si el
-- índice faltara, el aviso sigue funcionando (más lento): el código no lo exige.
CREATE INDEX auditoria_empresa_consumo_sin_cobertura_ix
  ON auditoria_empresa (empresa_id, entidad_id)
  WHERE accion = 'CONSUMO_SIN_COBERTURA';
