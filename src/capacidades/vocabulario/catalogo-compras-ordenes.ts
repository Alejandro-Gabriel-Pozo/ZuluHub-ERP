/**
 * Los textos de las pantallas de «Órdenes de compra» (N4, prefijo `compras.orden.`) que no estaban en `catalogo-compras.ts`: `orden.html`, tabla «Textos nuevos» (aprobados por el dueño el 09/11/2026, ajustada el
 * 18/11/2026, fila 285): «Pedido» y «Recibido» (las columnas de cada línea del detalle). «Orden» es la palabra del título «Orden 12» de la lista y del detalle (la usa la maqueta en «Órdenes de compra» y «Nueva orden»;
 * aceptada por delegación de textos, DDD:173). Existe aparte para no pasar el tope de largo de `catalogo-compras.ts` ni pisar a las otras pantallas de compras. Los demás textos de la pantalla son los ya aprobados.
 */
export const TEXTOS_DE_COMPRAS_ORDENES = {
  "compras.orden.orden": { porDefecto: "Orden" },
  "compras.orden.pedido": { porDefecto: "Pedido" },
  "compras.orden.recibido": { porDefecto: "Recibido" },
} as const;
