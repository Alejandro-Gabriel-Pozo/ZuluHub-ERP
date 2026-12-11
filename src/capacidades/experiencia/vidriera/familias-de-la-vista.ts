import type { SeccionPublicada } from "../../../puertos/vidriera-publica";
import { claveDeNombre } from "../../../primitivas/texto/nombre-de-producto";

/** Lo único que la armada de familias necesita saber de un producto de la vista (el tipo completo vive en `vista.ts`, que importa este archivo). */
type ProductoDeFamilia = Readonly<{
  precioEnLista: string;
  tamanos: readonly Readonly<{ nombre: string; precio: string }>[];
}>;

type Miembro<P> = Readonly<{ producto: P; nombreEnLaFamilia: string | null }>;

/**
 * Una familia de la sección que la carta DIBUJA agrupada (FAM-2c/2d y selector): su nombre, sus productos (todos los publicados, en el orden de la familia) con el nombre que se ve DENTRO del grupo (`null` =
 * el nombre completo) y la `forma` YA decidida por el servidor (`formaDeFamilia`, la única regla): `LINEA` (el precio una vez, y los `aparte`, que llevan otro precio y se muestran con el suyo), `TABLA`
 * (`celdas[i][j]` = precio del producto i en la medida j, `null` si no la ofrece), `LISTA` (más de 3 medidas) o `EN_FILA` (cada uno con su precio). Cada producto es el MISMO de `VistaDeSeccion.productos` (nombre
 * completo, dirección y precio propios): el nombre corto es solo presentación. Una familia que sale suelta no llega acá. Sin ids de la base (C-12).
 */
export type VistaDeFamilia<P extends ProductoDeFamilia = ProductoDeFamilia> = Readonly<{
  nombre: string;
  productos: readonly Miembro<P>[];
  forma:
    | Readonly<{ tipo: "LINEA"; precio: string; aparte: readonly Miembro<P>[] }>
    | Readonly<{
        tipo: "TABLA";
        medidas: readonly string[];
        celdas: readonly (readonly (string | null)[])[];
      }>
    | Readonly<{ tipo: "LISTA" }>
    | Readonly<{ tipo: "EN_FILA" }>;
}>;

/**
 * Las familias de una sección ya con los productos de la vista. La forma y los miembros los decidió el servidor sobre los productos publicados; acá solo se les pone el producto de la vista (con sus precios
 * ya formateados). Un miembro que no llegó a la vista queda fuera y una familia con menos de dos no se agrupa. Un producto está en una sola familia vigente (único de la base); si igual llegara repetido, entra
 * en la primera.
 */
export function familiasParaLaVista<P extends ProductoDeFamilia>(
  familias: SeccionPublicada["familias"],
  porId: ReadonlyMap<string, P>,
): readonly VistaDeFamilia<P>[] {
  const usados = new Set<string>();
  return (familias ?? []).flatMap((familia): VistaDeFamilia<P>[] => {
    const miembros = familia.productos.flatMap((miembro) => {
      const producto = porId.get(miembro.productoId);
      if (producto === undefined || usados.has(miembro.productoId)) return [];
      return [{ id: miembro.productoId, producto, nombreEnLaFamilia: miembro.nombreEnLaFamilia }];
    });
    if (miembros.length < 2) return [];
    miembros.forEach((m) => usados.add(m.id));
    const productos = miembros.map(({ producto, nombreEnLaFamilia }) => ({
      producto,
      nombreEnLaFamilia,
    }));
    const { forma } = familia;
    if (forma.tipo === "LINEA") {
      const aparte = new Set(forma.aparte);
      // Con dos o más miembros siempre hay uno en la línea (el servidor no manda a todos «aparte»); el respaldo es el primero.
      const [primero = miembros[0]] = miembros.filter((m) => !aparte.has(m.id));
      const enLaLinea = primero as (typeof miembros)[number];
      return [
        {
          nombre: familia.nombre,
          productos,
          forma: {
            tipo: "LINEA",
            // El precio que se dice una vez es el de la lista de cualquiera de los que van en la línea: todos son idénticos.
            precio: enLaLinea.producto.precioEnLista,
            aparte: miembros
              .filter((m) => aparte.has(m.id))
              .map(({ producto, nombreEnLaFamilia }) => ({ producto, nombreEnLaFamilia })),
          },
        },
      ];
    }
    if (forma.tipo === "TABLA") {
      return [
        {
          nombre: familia.nombre,
          productos,
          forma: {
            tipo: "TABLA",
            medidas: forma.medidas,
            celdas: productos.map(({ producto }) =>
              forma.medidas.map(
                (medida) =>
                  producto.tamanos.find((t) => claveDeNombre(t.nombre) === claveDeNombre(medida))
                    ?.precio ?? null,
              ),
            ),
          },
        },
      ];
    }
    return [{ nombre: familia.nombre, productos, forma }];
  });
}
