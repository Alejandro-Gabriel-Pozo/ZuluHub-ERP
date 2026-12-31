-- 0343_ventas_sin_descontar: índices para la lista «Ventas sin descontar» (DEC-STK-030).
-- Decisión del dueño, 29/12/2026: «Lo que no se pudo descontar queda en una lista [...] Al corregir el depósito o la receta, se descuenta desde ahí, una sola vez.»
--
-- Qué cambia: dos índices parciales sobre `auditoria_empresa`, sin tocar tablas, filas ni permisos.
--   * el primero hace barata la lista (las constancias de lo no descontado son pocas y la auditoría crece sin tope);
--   * el segundo es ÚNICO: cada pendiente (venta, renglón, producto y motivo) se resuelve UNA vez, aunque haya doble clic o dos personas a la vez.
-- La creación bloquea las altas de auditoría mientras dura (índice común, dentro de la transacción de la migración).
--
-- ADITIVA. Reversión: `migraciones/reversiones/0343_revertir_ventas_sin_descontar.sql`.

CREATE INDEX auditoria_empresa_stock_sin_descontar_ix
  ON auditoria_empresa (empresa_id, id)
  WHERE accion = 'STOCK_NO_DESCONTADO';

CREATE UNIQUE INDEX auditoria_empresa_sin_descontar_resuelto_uk
  ON auditoria_empresa (empresa_id, entidad, entidad_id, (coalesce(despues ->> 'renglon', '')), (despues ->> 'productoId'), (despues ->> 'motivo'))
  NULLS NOT DISTINCT
  WHERE accion = 'STOCK_SIN_DESCONTAR_RESUELTO';
