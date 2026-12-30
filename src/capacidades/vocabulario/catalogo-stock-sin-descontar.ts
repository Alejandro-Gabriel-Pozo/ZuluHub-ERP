/**
 * Los textos de «Ventas sin descontar» (prefijo `stock.sin_descontar.*`). Viven aparte de `catalogo-stock.ts` para que ninguno pase del tope de líneas; `catalogo.ts` los incluye y `catalogo.test.ts` los revisa
 * como a todos. «Confirmar» y «Ticket N.º» ya existían y no tienen clave nueva (una regla, un lugar).
 */
export const TEXTOS_DE_STOCK_SIN_DESCONTAR = {
  // «Ventas sin descontar» (DEC-STK-030): los textos los aceptó el orquestador (30/12/2026); el nombre de la lista es del dueño.
  "stock.sin_descontar.pantalla": {
    porDefecto: "Ventas sin descontar",
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-STK-030" },
  },
  "stock.sin_descontar.descontar": {
    porDefecto: "Descontar",
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-STK-030" },
  },
  "stock.sin_descontar.ya_ajustado": {
    porDefecto: "Ya lo ajusté",
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-STK-030" },
  },
  "stock.sin_descontar.vacio": {
    porDefecto: "No hay ventas sin descontar",
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-STK-030" },
  },
  "stock.sin_descontar.hay_mas": {
    porDefecto: "Hay más pendientes",
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-STK-030" },
  },
  "stock.sin_descontar.cantidad": {
    porDefecto: "Cantidad",
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-STK-030" },
  },
  "stock.sin_descontar.motivo_sin_deposito": {
    porDefecto: "Falta el depósito «De venta»",
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-STK-030" },
  },
  "stock.sin_descontar.motivo_unidad": {
    porDefecto: "La unidad de la receta no corresponde",
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-STK-030" },
  },
  "stock.sin_descontar.motivo_conversion": {
    porDefecto: "La cantidad de la receta no se puede convertir",
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-STK-030" },
  },
  "stock.sin_descontar.motivo_niveles": {
    porDefecto: "La receta tiene demasiados niveles",
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-STK-030" },
  },
  "stock.sin_descontar.motivo_por_peso": {
    porDefecto: "Opción en un producto por peso",
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-STK-030" },
  },
  "stock.sin_descontar.motivo_sin_detalle": {
    porDefecto: "No se puede recalcular: se anotó sin el detalle de la venta",
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-STK-030" },
  },
  "stock.sin_descontar.conteo": {
    porDefecto: "Hay un conteo del {fecha}. Puede que esto ya esté contado.",
    marcadores: ["fecha"],
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-STK-030" },
  },
} as const;
