import type { Kysely } from "kysely";
import { importeATexto, type Importe } from "../../../primitivas/dinero/importe";
import type { EmpresaId, PersonaId } from "../../../primitivas/identificadores/marca";
import type { CajaDb } from "./esquema";

export type DevolucionSinNotaNueva = Readonly<{
  empresa: EmpresaId;
  devolucionId: string;
  cobranzaId: string;
  importe: Importe;
  motivo: string;
  autorizadaPor: PersonaId;
  autorizadaEn: Date;
}>;

/**
 * Persistencia de la «devolución sin nota de crédito» (0197, C2): solo inserción (disparadores de la base, también para el dueño). Una fila por pedido de devolución hecho con el permiso
 * `devoluciones.registrar_sin_nota_de_credito`. Todo filtra por la empresa; el alta la repite y la valida la base (el pedido existe, es de esa cobranza y su importe es la suma de sus líneas).
 */
export interface RepositorioDeDevolucionesSinNota {
  /** Alta de la constancia. `devolucion_id` es único por empresa: la misma devolución no se registra dos veces. */
  insertar(nueva: DevolucionSinNotaNueva): Promise<void>;
  /** De esos pedidos de devolución, los que se hicieron sin nota de crédito (sus identificadores en minúscula). Solo lectura. */
  deLasDevoluciones(
    empresa: EmpresaId,
    devolucionIds: readonly string[],
  ): Promise<ReadonlySet<string>>;
}

export function crearRepositorioDeDevolucionesSinNota(
  db: Kysely<CajaDb>,
): RepositorioDeDevolucionesSinNota {
  return {
    async insertar(nueva) {
      await db
        .insertInto("devolucion_sin_nota_de_credito")
        .values({
          empresa_id: nueva.empresa,
          devolucion_id: nueva.devolucionId,
          cobranza_id: nueva.cobranzaId,
          importe: importeATexto(nueva.importe),
          motivo: nueva.motivo,
          autorizada_por: nueva.autorizadaPor,
          autorizada_en: nueva.autorizadaEn,
        })
        .execute();
    },

    async deLasDevoluciones(empresa, devolucionIds) {
      if (devolucionIds.length === 0) return new Set();
      const filas = await db
        .selectFrom("devolucion_sin_nota_de_credito")
        .select("devolucion_id")
        .where("empresa_id", "=", empresa)
        .where("devolucion_id", "in", devolucionIds)
        .execute();
      return new Set(filas.map((f) => f.devolucion_id.toLowerCase()));
    },
  };
}
