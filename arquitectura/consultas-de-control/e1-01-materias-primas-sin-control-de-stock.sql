-- E1-01 · CONSULTA DE CONTROL · SOLO LECTURA (un único SELECT; no escribe, no corrige nada).
-- Qué busca: las materias primas YA CREADAS que no controlan stock (no tienen artículo de stock activo): al comprarlas la compra se registra pero no entra nada a las existencias.
-- Las materias primas nuevas nacen controlando stock; estas no cambian solas: decide el dueño cuáles se pasan a «Se controla el stock» (desde la ficha del producto).
-- Cómo leerla: `cantidad_comprada_en_compras_recibidas` es la suma de lo que se compró (en la unidad base del producto) en compras confirmadas (no anuladas); es lo que, si se pasa el producto a
-- controlado, NO aparece en las existencias (la entrada de stock de una compra pasada no se genera sola: sería una carga inicial o un ajuste que decide el dueño). `compras_recibidas` cuenta las líneas.
-- `producto_activo` distingue lo vigente de lo desactivado (la desactivación no borra nada).
SELECT
  e.id                                          AS empresa_id,
  e.razon_social                                AS empresa,
  p.id                                          AS producto_id,
  p.nombre                                      AS producto,
  p.unidad_base_id                              AS unidad_base,
  p.activo                                      AS producto_activo,
  COALESCE(c.lineas, 0)                         AS compras_recibidas,
  COALESCE(c.cantidad, 0)                       AS cantidad_comprada_en_compras_recibidas,
  c.ultima_compra                               AS fecha_de_la_ultima_compra
FROM producto p
JOIN empresa e ON e.id = p.empresa_id
LEFT JOIN LATERAL (
  SELECT count(*)                  AS lineas,
         sum(l.cantidad_en_stock)  AS cantidad,
         max(r.fecha_negocio)      AS ultima_compra
    FROM linea_de_recepcion l
    JOIN recepcion r ON r.id = l.recepcion_id AND r.empresa_id = l.empresa_id
   WHERE l.empresa_id = p.empresa_id
     AND l.producto_id = p.id
     AND r.estado = 'CONFIRMADA'
) c ON true
WHERE p.clase_de_uso = 'MATERIA_PRIMA'
  AND NOT EXISTS (
    SELECT 1
      FROM articulo_de_stock a
     WHERE a.empresa_id = p.empresa_id
       AND a.producto_id = p.id
       AND a.activo
  )
ORDER BY e.razon_social, COALESCE(c.cantidad, 0) DESC, p.nombre;
