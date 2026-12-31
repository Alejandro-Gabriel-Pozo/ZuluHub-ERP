import { sql, type Kysely } from "kysely";
import {
  importeCero,
  importeDesdeTexto,
  sumar,
  type Importe,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { esUuidCanonico, type EmpresaId } from "../../../primitivas/identificadores/marca";
import type { SaldosDb } from "./esquema";

/**
 * QUÉ CUBRIÓ un cargo: un renglón por cada asiento que se le imputó, incluido lo que después se deshizo (dueño: «saber que esta abierto y poder rastrear porqué»). La suma de los VIGENTES es
 * exactamente lo imputado al cargo (`saldo_de_asiento`), así la lista cierra al centavo con lo que falta. Solo lectura.
 */
export type CoberturaDeUnCargo = Readonly<{
  asientoId: string;
  clase: string;
  origenTipo: string;
  origenId: string;
  fechaDeNegocio: string;
  /** Lo que ese asiento cubre hoy de este cargo; si se deshizo, lo que llegó a cubrir. */
  importe: Importe;
  vigente: boolean;
}>;

export interface LecturaDelHistorialDeUnCargo {
  delCargo(empresa: EmpresaId, cargoAsientoId: string): Promise<readonly CoberturaDeUnCargo[]>;
}

export function crearLecturaDelHistorialDeUnCargo(
  db: Kysely<SaldosDb>,
): LecturaDelHistorialDeUnCargo {
  return {
    async delCargo(empresa, cargoAsientoId) {
      if (!esUuidCanonico(cargoAsientoId)) return [];
      const filas = await db
        .selectFrom("imputacion_de_saldo as i")
        .innerJoin("asiento_de_saldo as a", (j) =>
          j.onRef("a.empresa_id", "=", "i.empresa_id").onRef("a.id", "=", "i.saldante_id"),
        )
        .select([
          "a.id as asiento_id",
          "a.clase",
          "a.origen_tipo",
          sql<string>`a.origen_id::text`.as("origen_id"),
          sql<string>`a.fecha_negocio::text`.as("fecha"),
          sql<string>`i.importe::text`.as("importe"),
        ])
        .where("i.empresa_id", "=", empresa)
        .where("i.saldado_id", "=", cargoAsientoId)
        .orderBy("i.registrado_en")
        .orderBy("i.numero")
        .execute();
      const cero = importeCero(ARS);
      const netos = new Map<string, Importe>();
      const porAsiento = new Map<string, CoberturaDeUnCargo>();
      for (const f of filas) {
        const importe = importeDesdeTexto(ARS, f.importe);
        const antes = porAsiento.get(f.asiento_id);
        const neto = sumar(netos.get(f.asiento_id) ?? cero, importe);
        netos.set(f.asiento_id, neto);
        porAsiento.set(f.asiento_id, {
          asientoId: f.asiento_id,
          clase: f.clase,
          origenTipo: f.origen_tipo,
          origenId: f.origen_id,
          fechaDeNegocio: f.fecha,
          vigente: neto.unidades > 0n,
          // Deshecho del todo: se muestra el último importe que se le había imputado.
          importe:
            neto.unidades > 0n ? neto : importe.unidades > 0n ? importe : (antes?.importe ?? cero),
        });
      }
      return [...porAsiento.values()];
    },
  };
}
