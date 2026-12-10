import type { VistaDeFamilia, VistaDeProducto, VistaDeSeccion } from "./vista";

/**
 * SUPUESTO P-2 (DEC-CAT-032, Padre «en nombre del dueño», 10/12/2026): en el Libro una familia se dibuja como UN grupo (el nombre de la familia y, debajo, una línea por producto con su nombre dentro
 * de la familia y SU precio) aunque los precios sean distintos. Revertirlo es poner `false` acá: todo vuelve a salir suelto, con el nombre completo.
 */
export const AGRUPAR_FAMILIAS_EN_EL_LIBRO = true;

/** Un renglón de la hoja de una sección del Libro: un producto suelto o una familia agrupada. */
export type RenglonDelLibro =
  | Readonly<{ tipo: "producto"; producto: VistaDeProducto }>
  | Readonly<{ tipo: "familia"; familia: VistaDeFamilia }>;

/**
 * Los renglones de una sección del Libro, en el orden de la carta: cada familia ocupa el lugar de su primer producto y sus demás productos no se repiten como sueltos. Los productos que no son
 * de ninguna familia agrupada siguen como siempre. Sin familias (o con `agrupar` apagado) son todos los productos, sueltos y con su nombre completo.
 */
export function renglonesDelLibro(
  seccion: VistaDeSeccion,
  agrupar: boolean = AGRUPAR_FAMILIAS_EN_EL_LIBRO,
): readonly RenglonDelLibro[] {
  const familias = agrupar ? (seccion.familias ?? []) : [];
  if (familias.length === 0) {
    return seccion.productos.map((producto) => ({ tipo: "producto", producto }));
  }
  const familiaDe = new Map<string, VistaDeFamilia>();
  for (const familia of familias) {
    for (const miembro of familia.productos) {
      if (!familiaDe.has(miembro.producto.segmento))
        familiaDe.set(miembro.producto.segmento, familia);
    }
  }
  const dibujadas = new Set<VistaDeFamilia>();
  return seccion.productos.flatMap((producto): RenglonDelLibro[] => {
    const familia = familiaDe.get(producto.segmento);
    if (familia === undefined) return [{ tipo: "producto", producto }];
    if (dibujadas.has(familia)) return [];
    dibujadas.add(familia);
    return [{ tipo: "familia", familia }];
  });
}
