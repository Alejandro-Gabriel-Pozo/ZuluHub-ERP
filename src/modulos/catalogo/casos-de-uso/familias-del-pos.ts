import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { LecturasDeCatalogo } from "./contrato";

/**
 * La familia a la que pertenece un producto en el POS (FAM-3): lo que la pantalla necesita para dibujar UN renglón que se despliega. La pantalla no decide nada de la familia:
 * recibe esto ya resuelto (la familia está activa, agrupa en el POS y el producto es miembro vigente).
 */
export type FamiliaDelProducto = Readonly<{
  id: string;
  nombre: string;
  /** «Mayor precio primero» (0170): sus productos salen de mayor a menor precio en el desplegable; `false` = el orden de la familia. Lo decide el servidor: la pantalla solo ordena. */
  mayorPrecioPrimero: boolean;
}>;

export type PertenenciaAFamilia = Readonly<{
  familia: FamiliaDelProducto;
  /** Cómo se llama dentro de la familia (solo para mostrar en el desplegable), o `null`: se ve el nombre completo. El de la cuenta, el ticket y la comanda es siempre el completo. */
  nombreEnLaFamilia: string | null;
  /** El lugar del producto en el orden de la familia (el que se arma en su ficha): el desplegable lo respeta. */
  posicion: number;
}>;

/**
 * Los productos de la empresa que son miembros vigentes de una familia ACTIVA con «Agrupar en el POS» encendido, por id de producto. Una familia con menos de dos miembros vigentes ni se
 * lee (nada que agrupar). Un producto está en una sola familia a lo sumo (índice único de la base). Lectura pura, filtrada por la empresa del contexto: una familia de otra empresa no existe.
 */
export async function familiasDelPosPorProducto(
  tx: Pick<LecturasDeCatalogo, "familias">,
  empresa: EmpresaId,
): Promise<ReadonlyMap<string, PertenenciaAFamilia>> {
  const porProducto = new Map<string, PertenenciaAFamilia>();
  const candidatas = (await tx.familias.todas(empresa)).filter(
    (f) => f.familia.activa && f.familia.agruparEnPos && f.miembros >= 2,
  );
  for (const { familia } of candidatas) {
    for (const m of await tx.familias.miembrosVigentes(empresa, familia.id)) {
      porProducto.set(m.productoId, {
        familia: {
          id: familia.id,
          nombre: familia.nombre,
          mayorPrecioPrimero: familia.mayorPrecioPrimero,
        },
        nombreEnLaFamilia: m.nombreEnLaFamilia,
        posicion: m.posicion,
      });
    }
  }
  return porProducto;
}

type ConFamilia = Readonly<{
  precio: Readonly<{ tipo: string }>;
  familia: FamiliaDelProducto | null;
  nombreEnLaFamilia: string | null;
  posicionEnLaFamilia: number | null;
}>;

/**
 * Con TODOS los productos que se ofrecen (todas las páginas juntas), deja la familia solo donde hay un grupo: un miembro sin precio (no se puede agregar) queda fuera de la fila y,
 * si de una familia quedan menos de dos productos, el que queda sale suelto con su nombre completo (`familia`, `nombreEnLaFamilia` y `posicionEnLaFamilia` en `null`). Es una regla del servidor: la pantalla
 * no cuenta ni decide. No cambia el orden ni lo demás de cada producto.
 */
export function soltarLasFamiliasSinGrupo<P extends ConFamilia>(
  productos: readonly P[],
): readonly P[] {
  const seOfrece = (p: P): boolean => p.precio.tipo !== "SIN_PRECIO";
  const cuantos = new Map<string, number>();
  for (const p of productos) {
    if (p.familia !== null && seOfrece(p)) {
      cuantos.set(p.familia.id, (cuantos.get(p.familia.id) ?? 0) + 1);
    }
  }
  return productos.map((p) => {
    if (p.familia === null) return p;
    const sigue = seOfrece(p) && (cuantos.get(p.familia.id) ?? 0) >= 2;
    return sigue ? p : { ...p, familia: null, nombreEnLaFamilia: null, posicionEnLaFamilia: null };
  });
}
