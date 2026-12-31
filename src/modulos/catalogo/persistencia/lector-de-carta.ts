import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { CatalogoDb } from "./esquema";
import { FORMA_DE_UUID } from "./filas";
import {
  leerProductosParaLaCarta,
  type FilaDeProductoParaLaCarta,
  type ProductoLeidoSinSeccion,
} from "./productos-para-la-carta";

/** Lo que la carta mira de cada producto que se vende, para decidir si sale y, si no, por qué (carta real §4.3 y §6.2). */
export type ProductoParaLaCarta = Readonly<{
  id: string;
  nombre: string;
  activo: boolean;
  /** `null` = el producto no tiene sección; `false` = tiene una sección apagada. */
  seccionActiva: boolean | null;
}>;

/** Un plato de la lista de «Carta en línea» (DEC-CAT-048): un producto activo que se vende, con su sección, su versión (la que lleva la foto) y su lugar guardado (`null` = sin fila). */
export type PlatoParaLaCarta = Readonly<{
  id: string;
  nombre: string;
  version: number;
  seccionId: string | null;
  orden: number | null;
}>;

/** El orden de los renglones de cada sección: su modo y la versión de ese orden (la que lleva «reordenar»). Sin bloquear: es una lectura. */
export type OrdenLeidoDeSeccion = Readonly<{
  seccionId: string;
  modo: "ALFABETICO" | "A_MANO";
  version: number;
}>;

/** Lectura de solo lectura para la carta: los productos que se venden (productos vendibles y de reventa) con el estado de su sección. */
export interface LectorDeCarta {
  productosQueSeVenden(empresa: EmpresaId): Promise<readonly ProductoParaLaCarta[]>;
  /** Los platos de la lista de «Carta en línea»: activos y que se venden (la misma regla que el orden de la carta, `productosDeLaSeccion`), por nombre. */
  platos(empresa: EmpresaId): Promise<readonly PlatoParaLaCarta[]>;
  /** El modo y la versión del orden de cada sección de la empresa. */
  ordenesDeSecciones(empresa: EmpresaId): Promise<readonly OrdenLeidoDeSeccion[]>;
  /**
   * Lo que el precio y la foto de la carta necesitan de esos productos (grupos, opciones, precios vigentes en la sucursal, foto), con la MISMA lectura de la carta pública
   * (`leerProductosParaLaCarta`). Ids que no tienen forma de id no se leen.
   */
  paraLaCarta(
    empresa: EmpresaId,
    sucursal: string,
    productoIds: readonly string[],
    ahora: Date,
  ): Promise<readonly ProductoLeidoSinSeccion[]>;
}

export function crearLectorDeCarta(db: Kysely<CatalogoDb>): LectorDeCarta {
  return {
    async productosQueSeVenden(empresa) {
      const filas = await db
        .selectFrom("producto as p")
        .leftJoin("seccion_de_vidriera as s", (j) =>
          j
            .onRef("s.id", "=", "p.seccion_de_vidriera_id")
            .onRef("s.empresa_id", "=", "p.empresa_id"),
        )
        .select(["p.id", "p.nombre", "p.activo", "p.seccion_de_vidriera_id", "s.activa"])
        .where("p.empresa_id", "=", empresa)
        .where("p.clase_de_uso", "in", ["VENDIBLE", "REVENTA"])
        .orderBy("p.nombre_clave")
        .orderBy("p.id")
        .execute();
      return filas.map((f) => ({
        id: f.id,
        nombre: f.nombre,
        activo: f.activo,
        seccionActiva: f.seccion_de_vidriera_id === null ? null : f.activa === true,
      }));
    },
    async platos(empresa) {
      const filas = await db
        .selectFrom("producto as p")
        .leftJoin("lugar_en_vidriera_de_producto as l", (join) =>
          join.onRef("l.producto_id", "=", "p.id").onRef("l.empresa_id", "=", "p.empresa_id"),
        )
        .select(["p.id", "p.nombre", "p.version", "p.seccion_de_vidriera_id", "l.orden"])
        .where("p.empresa_id", "=", empresa)
        .where("p.activo", "=", true)
        .where("p.se_vende", "=", true)
        .orderBy("p.nombre_clave")
        .orderBy("p.id")
        .execute();
      return filas.map((f) => ({
        id: f.id,
        nombre: f.nombre,
        version: f.version,
        seccionId: f.seccion_de_vidriera_id,
        orden: f.orden,
      }));
    },
    async ordenesDeSecciones(empresa) {
      const filas = await db
        .selectFrom("seccion_de_vidriera")
        .select(["id", "orden_de_renglones", "version_del_orden"])
        .where("empresa_id", "=", empresa)
        .execute();
      return filas.map((f) => ({
        seccionId: f.id,
        modo: f.orden_de_renglones === "A_MANO" ? "A_MANO" : "ALFABETICO",
        version: f.version_del_orden,
      }));
    },
    async paraLaCarta(empresa, sucursal, productoIds, ahora) {
      const ids = productoIds.filter((id) => FORMA_DE_UUID.test(id));
      if (ids.length === 0 || !FORMA_DE_UUID.test(sucursal)) return [];
      const filas: FilaDeProductoParaLaCarta[] = await db
        .selectFrom("producto")
        .select(["id", "nombre", "descripcion_en_vidriera", "activo"])
        .select([
          "foto_proveedor",
          "foto_cuenta",
          "foto_id_publico",
          "foto_version",
          "foto_extension",
          "foto_visible",
        ])
        .where("empresa_id", "=", empresa)
        .where("id", "in", ids)
        .orderBy("nombre_clave")
        .orderBy("id")
        .execute();
      const leidos = await leerProductosParaLaCarta(db, { empresa, sucursal, ahora, filas });
      return leidos.map((x) => x.leido);
    },
  };
}
