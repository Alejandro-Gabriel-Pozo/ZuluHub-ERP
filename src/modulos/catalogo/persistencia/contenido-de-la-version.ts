import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ComponenteDeConjunto, PlatoDeLista } from "../dominio/conjuntos";
import { opcionId, productoId, seccionDeCartaId } from "../dominio/identificadores";
import type { CatalogoDb } from "./esquema";

/** El contenido completo de una versión (lugares, listas y opciones predefinidas), en orden de posición. */
export type VersionDeConjunto = Readonly<{
  id: string;
  numero: number;
  componentes: readonly ComponenteDeConjunto[];
}>;

export async function contenidoDeLaVersion(
  db: Kysely<CatalogoDb>,
  empresa: EmpresaId,
  version: Readonly<{ id: string; numero: number }>,
): Promise<VersionDeConjunto> {
  const lugares = await db
    .selectFrom("componente_de_conjunto")
    .selectAll()
    .where("empresa_id", "=", empresa)
    .where("version_id", "=", version.id)
    .orderBy("posicion")
    .execute();
  const platos = await db
    .selectFrom("candidato_de_componente")
    .selectAll()
    .where("empresa_id", "=", empresa)
    .where("version_id", "=", version.id)
    .orderBy("posicion")
    .orderBy("orden")
    .execute();
  const opciones = await db
    .selectFrom("opcion_predefinida_de_candidato")
    .select(["posicion", "producto_id", "opcion_id"])
    .where("empresa_id", "=", empresa)
    .where("version_id", "=", version.id)
    .orderBy("opcion_id")
    .execute();
  const medidas = await db
    .selectFrom("medida_de_candidato")
    .select(["posicion", "producto_id", "variante_opcion_id"])
    .where("empresa_id", "=", empresa)
    .where("version_id", "=", version.id)
    .orderBy("orden")
    .execute();
  const componentes = lugares.map((l): ComponenteDeConjunto => {
    if (l.tipo === "FIJO" && l.producto_id !== null) {
      return {
        tipo: "FIJO",
        cantidad: l.cantidad,
        productoId: productoId(l.producto_id),
        varianteOpcionId: l.variante_opcion_id === null ? null : opcionId(l.variante_opcion_id),
      };
    }
    const lista = platos
      .filter((p) => p.posicion === l.posicion)
      .map((p): PlatoDeLista => ({
        productoId: productoId(p.producto_id),
        varianteOpcionId: p.variante_opcion_id === null ? null : opcionId(p.variante_opcion_id),
        opcionIds: opciones
          .filter((o) => o.posicion === p.posicion && o.producto_id === p.producto_id)
          .map((o) => opcionId(o.opcion_id)),
        medidas: medidas
          .filter((m) => m.posicion === p.posicion && m.producto_id === p.producto_id)
          .map((m) => opcionId(m.variante_opcion_id)),
      }));
    if (l.tipo === "ELECCION_EN_SECCION" && l.seccion_de_vidriera_id !== null) {
      return {
        tipo: "ELECCION_EN_SECCION",
        cantidad: l.cantidad,
        seccionDeCartaId: seccionDeCartaId(l.seccion_de_vidriera_id),
        platos: lista,
      };
    }
    if (l.tipo === "ELECCION_EN_LISTA" && l.seccion_de_vidriera_id === null) {
      return { tipo: "ELECCION_EN_LISTA", cantidad: l.cantidad, platos: lista };
    }
    // La base no deja guardar otra forma (`componente_forma_ck`): leerla es una falla, no un dato.
    throw new RangeError(`lugar de combo inválido en la base: ${l.tipo}`);
  });
  return { id: version.id, numero: version.numero, componentes };
}
