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
 * CON QUÉ SE SALDÓ cada cargo de un cliente, derivado del libro (sin columnas propias): cuánto queda, cuánto se pagó con plata (cobranza, saldo a favor o
 * seña aplicados), cuánto bajó por nota de crédito y cuánto por compensación. Una clase que no figura acá no suma en ninguno (todo nace cerrado).
 */
export type SaldadoDeCargo = Readonly<{
  pendiente: Importe;
  cobrado: Importe;
  notaDeCredito: Importe;
  compensado: Importe;
}>;

type Forma = "cobrado" | "notaDeCredito" | "compensado";

const FORMA_DE_LA_CLASE: ReadonlyMap<string, Forma> = new Map<string, Forma>([
  ["COBRANZA", "cobrado"],
  ["CREDITO_A_FAVOR", "cobrado"],
  ["SENA", "cobrado"],
  ["NOTA_DE_CREDITO_DE_VENTA", "notaDeCredito"],
  ["COMPENSACION", "compensado"],
]);

export interface LecturaDeSaldado {
  /**
   * El saldado del cargo vigente (A_COBRAR, orden 1) de cada origen, por id de origen; un origen sin cargo vigente no figura. Con `"bloquear"` toma
   * `FOR UPDATE` la fila de saldo de cada cargo (en orden de asiento): anular un pago o una compensación de ese cargo espera a que termine la transacción.
   */
  deLosCargos(
    empresa: EmpresaId,
    origenTipo: string,
    origenIds: readonly string[],
    bloquear?: "bloquear",
  ): Promise<ReadonlyMap<string, SaldadoDeCargo>>;
  /**
   * Cuánto del cargo vigente de cada origen salió de ESOS asientos saldantes (por ejemplo, las señas de una estadía), sin mezclarlo con lo que se cobró por otro lado; un origen sin nada de ellos no figura.
   */
  imputadoDesde(
    empresa: EmpresaId,
    origenTipo: string,
    origenIds: readonly string[],
    saldanteIds: readonly string[],
  ): Promise<ReadonlyMap<string, Importe>>;
}

/** El cargo vigente (A_COBRAR, orden 1) de cada origen: un solo criterio para las dos lecturas. */
function cargosVigentes(
  db: Kysely<SaldosDb>,
  empresa: EmpresaId,
  origenTipo: string,
  ids: readonly string[],
) {
  return db
    .selectFrom("asiento_de_saldo as a")
    .innerJoin("saldo_de_asiento as s", (j) =>
      j.onRef("s.empresa_id", "=", "a.empresa_id").onRef("s.asiento_id", "=", "a.id"),
    )
    .select([
      "a.id as asiento_id",
      sql<string>`a.origen_id::text`.as("origen_id"),
      sql<string>`(s.tope - s.importe_imputado)::text`.as("pendiente"),
    ])
    .where("a.empresa_id", "=", empresa)
    .where("a.sentido", "=", "A_COBRAR")
    .where("a.moneda", "=", ARS)
    .where("a.naturaleza", "=", "ORIGINAL")
    .where("a.origen_tipo", "=", origenTipo)
    .where(sql<boolean>`a.origen_id = any(${ids}::uuid[])`)
    .where("a.origen_orden", "=", 1)
    .where(sql<boolean>`a.importe > 0`)
    .where("s.anulado", "=", false)
    .orderBy("a.id");
}

export function crearLecturaDeSaldado(db: Kysely<SaldosDb>): LecturaDeSaldado {
  return {
    async deLosCargos(empresa, origenTipo, origenIds, bloquear) {
      const ids = origenIds.filter(esUuidCanonico);
      if (ids.length === 0) return new Map();
      const consulta = cargosVigentes(db, empresa, origenTipo, ids);
      const cargos = await (bloquear ? consulta.forUpdate("s") : consulta).execute();
      if (cargos.length === 0) return new Map();

      // Lectura aparte y DESPUÉS del bloqueo: ve las imputaciones que se hayan confirmado mientras se esperaba la fila.
      const imputado = await db
        .selectFrom("saldo_de_imputacion as i")
        .innerJoin("asiento_de_saldo as q", (j) =>
          j.onRef("q.empresa_id", "=", "i.empresa_id").onRef("q.id", "=", "i.saldante_id"),
        )
        .select([
          sql<string>`i.saldado_id::text`.as("saldado_id"),
          "q.clase as clase",
          sql<string>`sum(i.importe)::text`.as("importe"),
        ])
        .where("i.empresa_id", "=", empresa)
        .where(sql<boolean>`i.saldado_id = any(${cargos.map((c) => c.asiento_id)}::uuid[])`)
        .groupBy(["i.saldado_id", "q.clase"])
        .execute();

      return new Map(
        cargos.map((c) => {
          const saldado = {
            pendiente: importeDesdeTexto(ARS, c.pendiente),
            cobrado: importeCero(ARS),
            notaDeCredito: importeCero(ARS),
            compensado: importeCero(ARS),
          };
          for (const fila of imputado) {
            if (fila.saldado_id !== c.asiento_id) continue;
            const forma = FORMA_DE_LA_CLASE.get(fila.clase);
            if (forma !== undefined) {
              saldado[forma] = sumar(saldado[forma], importeDesdeTexto(ARS, fila.importe));
            }
          }
          return [c.origen_id, saldado] as const;
        }),
      );
    },
    async imputadoDesde(empresa, origenTipo, origenIds, saldanteIds) {
      const ids = origenIds.filter(esUuidCanonico);
      const saldantes = saldanteIds.filter(esUuidCanonico);
      if (ids.length === 0 || saldantes.length === 0) return new Map();
      const cargos = await cargosVigentes(db, empresa, origenTipo, ids).execute();
      if (cargos.length === 0) return new Map();
      const filas = await db
        .selectFrom("saldo_de_imputacion as i")
        .select([
          sql<string>`i.saldado_id::text`.as("saldado_id"),
          sql<string>`sum(i.importe)::text`.as("importe"),
        ])
        .where("i.empresa_id", "=", empresa)
        .where(sql<boolean>`i.saldado_id = any(${cargos.map((c) => c.asiento_id)}::uuid[])`)
        .where(sql<boolean>`i.saldante_id = any(${saldantes}::uuid[])`)
        .groupBy("i.saldado_id")
        .execute();
      return new Map(
        filas.flatMap((fila) => {
          const cargo = cargos.find((c) => c.asiento_id === fila.saldado_id);
          const importe = importeDesdeTexto(ARS, fila.importe);
          return cargo === undefined || importe.unidades === 0n
            ? []
            : [[cargo.origen_id, importe] as const];
        }),
      );
    },
  };
}
