/**
 * Los textos de la tarjeta de una familia del POS (prefijo `ventas.venta.`), en su propio archivo para que `catalogo-ventas.ts` no pase el tope de líneas por archivo.
 * «desde {precio}» (ej. «desde $ 900,00»): la tarjeta cerrada de una familia con precios distintos, venta rápida y mesa. Dueño, 17/12/2026, «Sí» a decir «desde $ …» (DEC-VEN-112); texto aceptado por
 * Padre por delegación (fila 173). `{precio}` es el importe ya formateado del producto más barato de la familia.
 */
export const TEXTOS_DE_FAMILIAS_EN_EL_POS = {
  "ventas.venta.familia_desde": {
    porDefecto: "desde {precio}",
    marcadores: ["precio"],
    fuente: { decision: "DEC-VEN-112" },
  },
} as const;
