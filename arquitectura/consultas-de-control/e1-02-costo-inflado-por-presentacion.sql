-- E1-02 · CONSULTA DE CONTROL · SOLO LECTURA (un único SELECT; no escribe, no corrige nada).
-- Qué busca: líneas de compra confirmadas con una presentación de cantidad fija (caja, pack) comprada con «Precio por» UNIDAD en la unidad base del producto.
-- Esa combinación es la que daba el costo inflado: el precio de la CAJA tomado como precio de UNA unidad, y el costo por unidad de stock multiplicado por el contenido.
-- No toda fila es un error (un proveedor puede cobrar de verdad por unidad): por eso se listan los candidatos con el costo que saldría si el precio cargado era el de la caja,
-- y la referencia (mediana del costo por unidad de las otras compras vigentes del mismo producto) para que decida la persona. Corrige el dueño, no esta consulta.
-- Cómo leerla: `costo_por_unidad_guardado` es lo que quedó en la línea; `costo_por_unidad_si_el_precio_era_de_la_caja` = precio cargado ÷ contenido de la presentación.
-- Motivo `PRECIO_IGUAL_AL_DE_OTRA_LINEA_POR_CAJA`: otra compra del mismo producto y presentación se cargó por caja con ese mismo precio (señal fuerte).
-- Motivo `COSTO_MUY_SUPERIOR_A_LA_REFERENCIA`: el costo guardado es al menos 2 veces la mediana de las otras compras. Motivo `REVISAR`: candidato sin otra señal.
-- Límite: mira el precio con que se guardó la línea; una corrección de precio posterior (correccion_de_compra) no se tiene en cuenta.
SELECT
  e.id                                          AS empresa_id,
  e.razon_social                                AS empresa,
  p.nombre                                      AS producto,
  pr.nombre                                     AS presentacion,
  pr.cantidad                                   AS contenido_en_unidad_base,
  r.numero                                      AS compra_numero,
  r.fecha_negocio                               AS fecha_de_la_compra,
  l.numero                                      AS linea,
  l.cantidad_de_compra                          AS cantidad_comprada,
  l.cantidad_en_stock                           AS entro_al_stock,
  l.precio_por_tipo                             AS precio_por,
  l.unidad_de_precio_id                         AS unidad_de_precio,
  l.precio                                      AS precio_cargado,
  l.importe                                     AS importe_de_la_linea,
  l.costo_por_unidad_de_stock                   AS costo_por_unidad_guardado,
  round(l.precio / pr.cantidad, 6)              AS costo_por_unidad_si_el_precio_era_de_la_caja,
  round(ref.mediana, 6)                         AS costo_por_unidad_de_referencia,
  CASE
    WHEN EXISTS (
      SELECT 1
        FROM linea_de_recepcion o
        JOIN recepcion ro ON ro.id = o.recepcion_id AND ro.empresa_id = o.empresa_id
       WHERE o.empresa_id = l.empresa_id
         AND o.producto_id = l.producto_id
         AND o.presentacion_id = l.presentacion_id
         AND o.precio_por_tipo = 'PRESENTACION'
         AND o.precio = l.precio
         AND ro.estado = 'CONFIRMADA'
    ) THEN 'PRECIO_IGUAL_AL_DE_OTRA_LINEA_POR_CAJA'
    WHEN ref.mediana IS NOT NULL AND l.costo_por_unidad_de_stock >= 2 * ref.mediana THEN 'COSTO_MUY_SUPERIOR_A_LA_REFERENCIA'
    ELSE 'REVISAR'
  END                                           AS motivo
FROM linea_de_recepcion l
JOIN recepcion r               ON r.id = l.recepcion_id AND r.empresa_id = l.empresa_id
JOIN empresa e                 ON e.id = l.empresa_id
JOIN producto p                ON p.id = l.producto_id AND p.empresa_id = l.empresa_id
JOIN presentacion_de_producto pr ON pr.id = l.presentacion_id AND pr.empresa_id = l.empresa_id
LEFT JOIN LATERAL (
  SELECT (percentile_cont(0.5) WITHIN GROUP (ORDER BY o.costo_por_unidad_de_stock::double precision))::numeric AS mediana
    FROM linea_de_recepcion o
    JOIN recepcion ro ON ro.id = o.recepcion_id AND ro.empresa_id = o.empresa_id
   WHERE o.empresa_id = l.empresa_id
     AND o.producto_id = l.producto_id
     AND ro.estado = 'CONFIRMADA'
     AND o.costo_por_unidad_de_stock IS NOT NULL
     AND (o.recepcion_id, o.numero) <> (l.recepcion_id, l.numero)
) ref ON true
WHERE r.estado = 'CONFIRMADA'
  AND l.presentacion_id IS NOT NULL
  AND NOT pr.de_peso_variable
  AND pr.cantidad > 1
  AND l.precio_por_tipo = 'UNIDAD'
  AND l.unidad_de_precio_id = p.unidad_base_id
  AND l.precio IS NOT NULL
ORDER BY e.razon_social, p.nombre, r.numero, l.numero;
