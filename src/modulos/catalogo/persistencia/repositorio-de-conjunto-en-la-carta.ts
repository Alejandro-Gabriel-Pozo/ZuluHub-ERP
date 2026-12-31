import type { Kysely } from "kysely";
import type { EmpresaId, PersonaId } from "../../../primitivas/identificadores/marca";
import type { CatalogoDb } from "./esquema";
import { FORMA_DE_UUID } from "./filas";

/** El interruptor «Sale en la carta» de una promoción en un local (0212), tal como lo guarda la base. */
export type ConjuntoEnLaCarta = Readonly<{
  sucursalId: string;
  productoId: string;
  seccionId: string;
  sale: boolean;
  version: number;
}>;

export type FijarConjuntoEnLaCarta = Readonly<{
  sucursalId: string;
  productoId: string;
  seccionId: string;
  /** El ESTADO que se quiere (no alterna). */
  sale: boolean;
  actualizadoPor: PersonaId;
  /** El instante lo pone quien llama (el reloj de la composición), no `now()` de la base. */
  actualizadoEn: Date;
}>;

/**
 * El interruptor «Sale en la carta» de una promoción, una fila por (local, promoción) (0212). Todo filtra por empresa y corre en la transacción de quien llama (que autoriza, valida la
 * sección y audita). Nada se borra: apagar es `sale = false`.
 */
export interface RepositorioDeConjuntoEnLaCarta {
  /** La fila del local tomada (`FOR UPDATE`), o `null` si nunca se tocó. Si no existe no hay nada que tomar: la carrera con otro alta la resuelve `fijar`. */
  bloquear(
    empresa: EmpresaId,
    sucursal: string,
    productoId: string,
  ): Promise<ConjuntoEnLaCarta | null>;
  /** Las filas del local (todas las promociones que alguna vez se prendieron o apagaron en él), por promoción. */
  delLocal(empresa: EmpresaId, sucursal: string): Promise<readonly ConjuntoEnLaCarta[]>;
  /**
   * Fija el ESTADO (no alterna): crea la fila o cambia la que haya. Es `INSERT … ON CONFLICT DO NOTHING` y, si ya había fila, un `UPDATE` en la misma transacción (no `DO UPDATE`: la regla
   * de lint del repositorio prohíbe el upsert que pisa en silencio; acá pisar es lo pedido y quien llama ya tomó el producto y comparó el estado). Dos altas a la vez dejan UNA fila.
   */
  fijar(empresa: EmpresaId, cambio: FijarConjuntoEnLaCarta): Promise<ConjuntoEnLaCarta>;
}

type Fila = Readonly<{
  sucursal_id: string;
  producto_id: string;
  seccion_de_vidriera_id: string;
  sale: boolean;
  version: number;
}>;

const aConjuntoEnLaCarta = (f: Fila): ConjuntoEnLaCarta => ({
  sucursalId: f.sucursal_id,
  productoId: f.producto_id,
  seccionId: f.seccion_de_vidriera_id,
  sale: f.sale,
  version: f.version,
});

export function crearRepositorioDeConjuntoEnLaCarta(
  db: Kysely<CatalogoDb>,
): RepositorioDeConjuntoEnLaCarta {
  return {
    async bloquear(empresa, sucursal, productoId) {
      if (!FORMA_DE_UUID.test(sucursal) || !FORMA_DE_UUID.test(productoId)) return null;
      const fila = await db
        .selectFrom("conjunto_en_la_vidriera")
        .selectAll()
        .where("empresa_id", "=", empresa)
        .where("sucursal_id", "=", sucursal)
        .where("producto_id", "=", productoId)
        .forUpdate()
        .executeTakeFirst();
      return fila === undefined ? null : aConjuntoEnLaCarta(fila);
    },
    async delLocal(empresa, sucursal) {
      if (!FORMA_DE_UUID.test(sucursal)) return [];
      const filas = await db
        .selectFrom("conjunto_en_la_vidriera")
        .selectAll()
        .where("empresa_id", "=", empresa)
        .where("sucursal_id", "=", sucursal)
        .orderBy("producto_id")
        .execute();
      return filas.map(aConjuntoEnLaCarta);
    },
    async fijar(empresa, cambio) {
      const valores = {
        seccion_de_vidriera_id: cambio.seccionId,
        sale: cambio.sale,
        actualizado_por: cambio.actualizadoPor,
        actualizado_en: cambio.actualizadoEn,
      };
      const insertada = await db
        .insertInto("conjunto_en_la_vidriera")
        .values({
          empresa_id: empresa,
          sucursal_id: cambio.sucursalId,
          producto_id: cambio.productoId,
          ...valores,
        })
        .onConflict((oc) => oc.doNothing())
        .returningAll()
        .executeTakeFirst();
      if (insertada !== undefined) return aConjuntoEnLaCarta(insertada);
      const cambiada = await db
        .updateTable("conjunto_en_la_vidriera")
        .set(valores)
        .where("empresa_id", "=", empresa)
        .where("sucursal_id", "=", cambio.sucursalId)
        .where("producto_id", "=", cambio.productoId)
        .returningAll()
        .executeTakeFirstOrThrow();
      return aConjuntoEnLaCarta(cambiada);
    },
  };
}
