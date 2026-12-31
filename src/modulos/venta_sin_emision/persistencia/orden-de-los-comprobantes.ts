import { sql } from "kysely";

/**
 * Las columnas del orden de la lista, en orden: la fecha, la clase (factura, nota de débito, nota de crédito, tique), la letra del tipo (el tique no lleva), el punto de venta, el número y el id (único). `alias` es el del
 * comprobante y `punto` el de su punto de venta.
 */
const columnasDelOrden = (alias: string, punto: string) => [
  sql`${sql.ref(`${alias}.fecha_del_comprobante`)}`,
  sql`CASE ${sql.ref(`${alias}.clase`)} WHEN 'FACTURA' THEN 1 WHEN 'NOTA_DE_DEBITO' THEN 2 WHEN 'NOTA_DE_CREDITO' THEN 3 WHEN 'TIQUE' THEN 4 ELSE 9 END`,
  sql`(CASE WHEN ${sql.ref(`${alias}.tipo`)} = 'TIQUE' THEN '' ELSE right(${sql.ref(`${alias}.tipo`)}, 1) END COLLATE "C")`,
  sql`${sql.ref(`${punto}.numero`)}`,
  sql`${sql.ref(`${alias}.numero`)}`,
  sql`${sql.ref(`${alias}.id`)}`,
];
export const columnasDeOrden = (alias: string, punto: string) =>
  sql.join(columnasDelOrden(alias, punto));
export const claveDeOrden = (alias: string, punto: string) =>
  sql`(${columnasDeOrden(alias, punto)})`;
/** `ORDER BY` con el mismo orden total en el sentido pedido. */
export const ordenarPor = (alias: string, punto: string, descendente: boolean) =>
  sql.join(
    columnasDelOrden(alias, punto).map((c) => (descendente ? sql`${c} DESC` : sql`${c} ASC`)),
  );
