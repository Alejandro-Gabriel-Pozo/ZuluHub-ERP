import {
  importeDesdeJson,
  importesIguales,
  type ImporteJson,
} from "../../../primitivas/dinero/importe";

/** Lo que la carta sabe del precio de un miembro de familia: el precio de la lista y si es «desde» o lleva medida (más de un precio posible). */
export type PrecioDeMiembro = Readonly<{
  importe: ImporteJson;
  desde: boolean;
  medida: string | null;
}>;

/**
 * LA regla de «la familia tiene un solo precio» (FAM-2d; pedido del dueño, 10/12/2026): todos los miembros visibles cuestan exactamente lo mismo, en la misma moneda. El importe se compara como decimal exacto
 * (`importesIguales`), nunca como `number`. Un miembro con más de un precio posible (`desde`) o con medida no tiene un precio único: la familia sigue como un título con una línea por producto y su precio.
 * Con menos de dos miembros, o con un importe que no se puede leer (no debería llegar de la base), no hay precio único: ante la duda se muestra cada precio.
 */
export function laFamiliaTieneUnSoloPrecio(miembros: readonly PrecioDeMiembro[]): boolean {
  if (miembros.length < 2) return false;
  if (miembros.some((m) => m.desde || m.medida !== null)) return false;
  try {
    const [primero, ...resto] = miembros.map((m) => importeDesdeJson(m.importe));
    return resto.every((importe) => importesIguales(importe, primero!));
  } catch {
    return false;
  }
}
