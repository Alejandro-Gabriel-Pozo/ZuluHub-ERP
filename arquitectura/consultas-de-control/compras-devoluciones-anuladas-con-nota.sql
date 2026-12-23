-- COMPRAS · CONSULTA DE CONTROL · SOLO LECTURA (un único SELECT; no escribe, no corrige nada). La corre el dueño de la base (evade RLS: ve todas las empresas).
-- Qué busca: devoluciones al proveedor YA ANULADAS que una nota de crédito todavía VIGENTE cubre: el stock volvió y el descuento sigue aplicado. Desde la migración 0233 no se pueden generar más.
-- Cómo resolver cada fila (lo decide el dueño): anular esa nota desde «Notas de la factura» y, si la devolución sí ocurrió, volver a registrarla y cargar la nota de nuevo.
-- Límite: solo ve las notas que tildaron la devolución al cargarse; una nota suelta no queda vinculada.
SELECT
  e.id                          AS empresa_id,
  e.razon_social                AS empresa,
  d.numero                      AS devolucion_numero,
  d.anulada_en                  AS devolucion_anulada_en,
  n.id                          AS nota_id,
  n.punto_de_venta              AS nota_punto_de_venta,
  n.numero                      AS nota_numero,
  n.total_segun_factura         AS nota_total
FROM devolucion_cubierta_por_nota c
JOIN devolucion_a_proveedor d ON d.id = c.devolucion_id AND d.empresa_id = c.empresa_id
JOIN comprobante_de_proveedor n ON n.id = c.nota_id AND n.empresa_id = c.empresa_id
JOIN empresa e ON e.id = c.empresa_id
WHERE d.estado = 'ANULADA' AND n.estado = 'REGISTRADO'
ORDER BY e.razon_social, d.numero;
