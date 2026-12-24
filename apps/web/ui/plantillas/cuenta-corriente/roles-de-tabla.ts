/**
 * Los roles que una tabla ya tiene, escritos otra vez: en el celular sus filas pasan a ser bloques (`display`) y ahí el navegador puede dejar de anunciarla como tabla.
 * Van por esparcido porque el lint los da por redundantes (lo son solo mientras el `display` sea de tabla).
 */
export const ROL = {
  tabla: { role: "table" },
  grupo: { role: "rowgroup" },
  fila: { role: "row" },
  columna: { role: "columnheader" },
  encabezadoDeFila: { role: "rowheader" },
  celda: { role: "cell" },
} as const;
