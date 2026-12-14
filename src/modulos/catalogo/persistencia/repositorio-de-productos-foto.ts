import type { Kysely } from "kysely";
import type { PartesDeDireccion } from "../../../capacidades/activos/direccion-externa";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ProductoId } from "../dominio/identificadores";
import type { Producto } from "../dominio/modelo";
import type { CatalogoDb } from "./esquema";
import { aProducto } from "./filas";

/**
 * Solo la foto y su visibilidad (DEC-CAT-044): caso de uso APARTE de la ficha (`editarFotoDeProducto`, no `actualizarFicha`), en su propio archivo
 * para que `repositorio-de-productos.ts` no pase el tope de líneas por archivo (mismo motivo que separa `esquema-de-producto.ts` de `esquema.ts`).
 */
export async function actualizarFotoDeProducto(
  db: Kysely<CatalogoDb>,
  empresa: EmpresaId,
  id: ProductoId,
  versionEsperada: number,
  cambios: Readonly<{ foto: PartesDeDireccion | null; fotoVisible: boolean }>,
): Promise<Producto | null> {
  const fila = await db
    .updateTable("producto")
    .set({
      foto_proveedor: cambios.foto?.proveedor ?? null,
      foto_cuenta: cambios.foto?.cuenta ?? null,
      foto_id_publico: cambios.foto?.idPublico ?? null,
      foto_version: cambios.foto?.version ?? null,
      foto_extension: cambios.foto?.extension ?? null,
      foto_visible: cambios.fotoVisible,
    })
    .where("empresa_id", "=", empresa)
    .where("id", "=", id)
    .where("version", "=", versionEsperada)
    .returningAll()
    .executeTakeFirst();
  return fila === undefined ? null : aProducto(fila);
}
