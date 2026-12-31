import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { CatalogoDb } from "./esquema";
import { FORMA_DE_UUID } from "./filas";
import { aSeccion, type SeccionDeCarta } from "./repositorio-de-productos";

/**
 * Lo que `reordenar` y `reactivar` secciones de la carta necesitan y el repositorio de productos no tiene (carta real §6.1). Todo filtra por empresa y corre en
 * la transacción de quien llama (que es quien autoriza y audita). Una sección no se borra: se apaga y se vuelve a prender.
 */
export interface RepositorioDeSecciones {
  /** TODAS las secciones, activas o no, en el orden de la carta: la lista de la ficha necesita las apagadas para «volver a prender». */
  todas(empresa: EmpresaId): Promise<readonly SeccionDeCarta[]>;
  /**
   * Lo mismo que `todas`, con cuántos productos (de CUALQUIER estado) apuntan a cada una, en UNA consulta (sin una por sección). La pantalla de secciones
   * muestra la cantidad también de las apagadas.
   */
  todasConProductos(empresa: EmpresaId): Promise<readonly SeccionConProductos[]>;
  /**
   * Las secciones ACTIVAS, tomadas con `FOR UPDATE` en un orden fijo (por `id`): dos reordenamientos a la vez toman las mismas filas en el mismo orden, así
   * que uno espera al otro y no hay cruce. Se devuelven en el orden de la carta (`orden` y, si empatan, `nombre_clave` e `id`).
   */
  bloquearActivas(empresa: EmpresaId): Promise<readonly SeccionDeCarta[]>;
  /** `null` si la versión ya no es la esperada (o la sección no es de la empresa). */
  cambiarOrden(
    empresa: EmpresaId,
    id: string,
    versionEsperada: number,
    orden: number,
  ): Promise<SeccionDeCarta | null>;
  /** Vuelve a prender una sección apagada; no toca su orden ni sus productos. `null` si no es de la empresa. */
  reactivar(empresa: EmpresaId, id: string): Promise<SeccionDeCarta | null>;
}

export type SeccionConProductos = Readonly<{ seccion: SeccionDeCarta; productos: number }>;

export function crearRepositorioDeSecciones(db: Kysely<CatalogoDb>): RepositorioDeSecciones {
  return {
    async todas(empresa) {
      const filas = await db
        .selectFrom("seccion_de_vidriera")
        .selectAll()
        .where("empresa_id", "=", empresa)
        .orderBy("orden")
        .orderBy("nombre_clave")
        .orderBy("id")
        .execute();
      return filas.map(aSeccion);
    },
    async todasConProductos(empresa) {
      const filas = await db
        .selectFrom("seccion_de_vidriera as s")
        .leftJoin("producto as p", (join) =>
          join
            .onRef("p.seccion_de_vidriera_id", "=", "s.id")
            .onRef("p.empresa_id", "=", "s.empresa_id"),
        )
        .selectAll("s")
        .select(sql<string>`count(p.id)`.as("productos"))
        .where("s.empresa_id", "=", empresa)
        .groupBy("s.id")
        .orderBy("s.orden")
        .orderBy("s.nombre_clave")
        .orderBy("s.id")
        .execute();
      return filas.map((f) => ({ seccion: aSeccion(f), productos: Number(f.productos) }));
    },
    async bloquearActivas(empresa) {
      const filas = await db
        .selectFrom("seccion_de_vidriera")
        .selectAll()
        .where("empresa_id", "=", empresa)
        .where("activa", "=", true)
        .orderBy("id")
        .forUpdate()
        .execute();
      // El orden de la carta: `orden`, luego nombre (sin mayúsculas) y luego id, igual que las listas y la carta pública (H3: dos secciones pueden empatar en `orden`).
      const comparar = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
      return [...filas]
        .sort(
          (a, b) =>
            a.orden - b.orden || comparar(a.nombre_clave, b.nombre_clave) || comparar(a.id, b.id),
        )
        .map(aSeccion);
    },
    async cambiarOrden(empresa, id, versionEsperada, orden) {
      if (!FORMA_DE_UUID.test(id)) return null;
      const fila = await db
        .updateTable("seccion_de_vidriera")
        .set({ orden })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("version", "=", versionEsperada)
        .returningAll()
        .executeTakeFirst();
      return fila === undefined ? null : aSeccion(fila);
    },
    async reactivar(empresa, id) {
      if (!FORMA_DE_UUID.test(id)) return null;
      const fila = await db
        .updateTable("seccion_de_vidriera")
        .set({ activa: true })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .returningAll()
        .executeTakeFirst();
      return fila === undefined ? null : aSeccion(fila);
    },
  };
}
