import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { VentasDb } from "./esquema";

/**
 * Los sellos de la línea de un combo (0181, E8 §3.4): la versión vendida, cada unidad con su producto, nombres, medida, precio de lista y alícuota, y las opciones
 * de cada unidad, todo como lo cotizó el catálogo AL VENDER. Se escriben en la misma transacción que la línea (la base exige al confirmar que estén completos) y
 * nunca se cambian. Todo filtra por la empresa.
 */

export type OpcionSellada = Readonly<{
  opcionId: string;
  versionDeOpcionId: string;
  grupoId: string;
  nombreDeGrupo: string;
  nombre: string;
}>;

export type UnidadSellada = Readonly<{
  posicion: number;
  unidad: number;
  productoId: string;
  descripcion: string;
  nombreDeCocina: string | null;
  variante: Readonly<{ opcionId: string; versionDeOpcionId: string; nombre: string }> | null;
  precioId: string | null;
  precioDeLista: string;
  alicuota: string;
  opciones: readonly OpcionSellada[];
}>;

export type LineaDeConjuntoSellada = Readonly<{
  lineaId: string;
  productoId: string;
  versionId: string;
  /** En orden `(posición, unidad)`. */
  unidades: readonly UnidadSellada[];
}>;

export type RepositorioDeLineasDeConjunto = Readonly<{
  /** Sella la línea (ya insertada en esta transacción): la versión, sus unidades y sus opciones. */
  sellar(empresa: EmpresaId, sellos: LineaDeConjuntoSellada): Promise<void>;
  /** Los sellos de las líneas que son de un combo (las demás no figuran). */
  deLasLineas(
    empresa: EmpresaId,
    lineaIds: readonly string[],
  ): Promise<ReadonlyMap<string, LineaDeConjuntoSellada>>;
}>;

export function crearRepositorioDeLineasDeConjunto(
  db: Kysely<VentasDb>,
): RepositorioDeLineasDeConjunto {
  return {
    async sellar(empresa, sellos) {
      await db
        .insertInto("linea_cuenta_conjunto")
        .values({
          empresa_id: empresa,
          linea_id: sellos.lineaId,
          producto_id: sellos.productoId,
          version_id: sellos.versionId,
        })
        .execute();
      await db
        .insertInto("linea_cuenta_componente")
        .values(
          sellos.unidades.map((u) => ({
            empresa_id: empresa,
            linea_id: sellos.lineaId,
            version_id: sellos.versionId,
            posicion: u.posicion,
            unidad: u.unidad,
            producto_id: u.productoId,
            descripcion: u.descripcion,
            nombre_de_cocina: u.nombreDeCocina,
            variante_opcion_id: u.variante?.opcionId ?? null,
            variante_version_de_opcion_id: u.variante?.versionDeOpcionId ?? null,
            variante_nombre: u.variante?.nombre ?? null,
            precio_id: u.precioId,
            precio_de_lista: u.precioDeLista,
            alicuota: u.alicuota,
            opciones: u.opciones.length,
          })),
        )
        .execute();
      const opciones = sellos.unidades.flatMap((u) =>
        u.opciones.map((o, i) => ({
          empresa_id: empresa,
          linea_id: sellos.lineaId,
          posicion: u.posicion,
          unidad: u.unidad,
          orden: i + 1,
          opcion_id: o.opcionId,
          version_de_opcion_id: o.versionDeOpcionId,
          grupo_id: o.grupoId,
          nombre_de_grupo: o.nombreDeGrupo,
          nombre: o.nombre,
          clase: "INCLUIDA",
        })),
      );
      if (opciones.length > 0) {
        await db.insertInto("componente_de_linea_opcion").values(opciones).execute();
      }
    },
    async deLasLineas(empresa, lineaIds) {
      const salida = new Map<string, LineaDeConjuntoSellada>();
      if (lineaIds.length === 0) return salida;
      const lineas = await db
        .selectFrom("linea_cuenta_conjunto")
        .select(["linea_id", "producto_id", "version_id"])
        .where("empresa_id", "=", empresa)
        .where("linea_id", "in", lineaIds)
        .execute();
      if (lineas.length === 0) return salida;
      const ids = lineas.map((l) => l.linea_id);
      const unidades = await db
        .selectFrom("linea_cuenta_componente")
        .selectAll()
        .where("empresa_id", "=", empresa)
        .where("linea_id", "in", ids)
        .orderBy("linea_id")
        .orderBy("posicion")
        .orderBy("unidad")
        .execute();
      const opciones = await db
        .selectFrom("componente_de_linea_opcion")
        .selectAll()
        .where("empresa_id", "=", empresa)
        .where("linea_id", "in", ids)
        .orderBy("orden")
        .execute();
      for (const l of lineas) {
        salida.set(l.linea_id, {
          lineaId: l.linea_id,
          productoId: l.producto_id,
          versionId: l.version_id,
          unidades: unidades
            .filter((u) => u.linea_id === l.linea_id)
            .map((u) => ({
              posicion: u.posicion,
              unidad: u.unidad,
              productoId: u.producto_id,
              descripcion: u.descripcion,
              nombreDeCocina: u.nombre_de_cocina,
              variante:
                u.variante_opcion_id === null ||
                u.variante_version_de_opcion_id === null ||
                u.variante_nombre === null
                  ? null
                  : {
                      opcionId: u.variante_opcion_id,
                      versionDeOpcionId: u.variante_version_de_opcion_id,
                      nombre: u.variante_nombre,
                    },
              precioId: u.precio_id,
              precioDeLista: u.precio_de_lista,
              alicuota: u.alicuota,
              opciones: opciones
                .filter(
                  (o) =>
                    o.linea_id === u.linea_id && o.posicion === u.posicion && o.unidad === u.unidad,
                )
                .map((o) => ({
                  opcionId: o.opcion_id,
                  versionDeOpcionId: o.version_de_opcion_id,
                  grupoId: o.grupo_id,
                  nombreDeGrupo: o.nombre_de_grupo,
                  nombre: o.nombre,
                })),
            })),
        });
      }
      return salida;
    },
  };
}
