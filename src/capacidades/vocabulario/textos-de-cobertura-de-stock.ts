/**
 * Los avisos de un insumo de una opción que no tiene de dónde descontar (DEC-STK-026): sin artículo activo ni receta vigente. Al cargar el consumo de la opción y al vender (el cobro).
 * Textos redactados por la sesión de stock y aceptados por Padre el 17/12/2026 (delegación del dueño, fila 173) con la respuesta del dueño del 17/12/2026 sobre las guarniciones sin artículo ni
 * receta. Los dos son avisos: la venta y el guardado no se frenan.
 */
export const TEXTOS_DE_STOCK_COBERTURA = {
  "stock.cobertura.al_cargar": {
    porDefecto: "No descuenta stock al vender: {insumos} no tiene artículo ni receta",
    marcadores: ["insumos"],
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-STK-026" },
  },
  "stock.cobertura.al_vender": {
    porDefecto: "No descontó stock de: {insumos} (sin artículo ni receta)",
    marcadores: ["insumos"],
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-STK-026" },
  },
} as const;
