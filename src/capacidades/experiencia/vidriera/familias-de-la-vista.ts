import type { SeccionPublicada } from "../../../puertos/vidriera-publica";
import { formaDeLaFamilia } from "./forma-de-la-familia";
import type { PrecioDeMiembro } from "./precio-unico-de-la-familia";
import type { VistaDeProducto } from "./vista";

/**
 * Una familia de la sección que la carta DIBUJA agrupada (FAM-2c/2d): su nombre, sus productos con el nombre que se ve DENTRO del grupo (`null` = el nombre completo) y la `forma` ya decidida
 * (`formaDeLaFamilia`): `LINEA` (el precio una vez), `TABLA` (columnas = medidas; `celdas[i][j]` = precio del producto i en la medida j, `null` si no la ofrece) o `LISTA` (más de 3 medidas).
 * Una familia que sale suelta no llega acá. Cada producto es el MISMO de `VistaDeSeccion.productos` (nombre completo, dirección y precio propios): el nombre corto es solo presentación. Sin ids de la base (C-12).
 */
export type VistaDeFamilia = Readonly<{
  nombre: string;
  productos: readonly Readonly<{ producto: VistaDeProducto; nombreEnLaFamilia: string | null }>[];
  forma:
    | Readonly<{ tipo: "LINEA"; precio: string }>
    | Readonly<{
        tipo: "TABLA";
        medidas: readonly string[];
        celdas: readonly (readonly (string | null)[])[];
      }>
    | Readonly<{ tipo: "LISTA" }>;
}>;

/**
 * Las familias de una sección ya con los productos de la vista: un miembro que no llegó a la vista (precio que no se pudo calcular) queda fuera, y una familia que se queda con menos de dos
 * productos no se agrupa (sus productos salen sueltos, con el nombre completo). Un producto está en una sola familia vigente (único de la base); si igual llegara repetido, entra en la primera.
 */
export function familiasParaLaVista(
  familias: SeccionPublicada["familias"],
  porId: ReadonlyMap<string, { producto: VistaDeProducto; precio: PrecioDeMiembro }>,
): readonly VistaDeFamilia[] {
  const usados = new Set<string>();
  return (familias ?? []).flatMap((familia): VistaDeFamilia[] => {
    const productos = familia.productos.flatMap((miembro) => {
      const visto = porId.get(miembro.productoId);
      if (visto === undefined || usados.has(miembro.productoId)) return [];
      return [
        {
          productoId: miembro.productoId,
          producto: visto.producto,
          precio: visto.precio,
          nombreEnLaFamilia: miembro.nombreEnLaFamilia,
        },
      ];
    });
    if (productos.length < 2) return [];
    const forma = formaDeLaFamilia(
      productos.map((m) => ({ precio: m.precio, medidas: m.producto.tamanos })),
    );
    // Una familia que sale suelta (precios distintos, mezcla con y sin medidas) no es un renglón de la carta: cada producto va en su línea.
    if (forma.tipo === "SUELTOS") return [];
    productos.forEach((m) => usados.add(m.productoId));
    return [
      {
        nombre: familia.nombre,
        productos: productos.map(({ producto, nombreEnLaFamilia }) => ({
          producto,
          nombreEnLaFamilia,
        })),
        forma:
          forma.tipo === "LINEA"
            ? // El precio que se dice una vez es el de la lista de cualquiera de ellos: todos son idénticos.
              {
                tipo: "LINEA",
                precio: (productos[0] as { producto: VistaDeProducto }).producto.precioEnLista,
              }
            : forma,
      },
    ];
  });
}
