import { type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { TramoDeCancelacion } from "../dominio/cancelacion";
import type { ReservasDb } from "./esquema";

/** La política de cancelación de cada sucursal (0313): versiones de solo alta. */
export type PoliticaDeCancelacion = Readonly<{
  id: string;
  sucursalId: string;
  texto: string | null;
  tramos: readonly TramoDeCancelacion[];
}>;

export interface RepositorioDePoliticas {
  porId(empresa: EmpresaId, id: string): Promise<PoliticaDeCancelacion | null>;
  /** La última cargada en esa sucursal: la que toman las reservas nuevas. `null`: ninguna, rige la de fábrica. */
  vigente(empresa: EmpresaId, sucursalId: string): Promise<PoliticaDeCancelacion | null>;
  /** La versión que regía cuando se cargó la estadía (los dos momentos los pone la base). Sin ninguna, `[]`: rige la de fábrica. */
  tramosDeLaEstadia(empresa: EmpresaId, estadiaId: string): Promise<readonly TramoDeCancelacion[]>;
  insertar(
    empresa: EmpresaId,
    politica: PoliticaDeCancelacion & Readonly<{ creadaPor: string }>,
  ): Promise<void>;
}

export function crearRepositorioDePoliticas(db: Kysely<ReservasDb>): RepositorioDePoliticas {
  const tramosDe = async (empresa: EmpresaId, politicaId: string) =>
    (
      await db
        .selectFrom("tramo_de_cancelacion")
        .select(["horas_antes", "porcentaje_que_devuelve", "destino_de_lo_no_devuelto"])
        .where("empresa_id", "=", empresa)
        .where("politica_id", "=", politicaId)
        .orderBy("horas_antes", "desc")
        .execute()
    ).map((f) => ({
      horasAntes: f.horas_antes,
      porcentajeQueSeDevuelve: f.porcentaje_que_devuelve,
      destinoDeLoNoDevuelto: f.destino_de_lo_no_devuelto,
    }));
  const porId = async (empresa: EmpresaId, id: string): Promise<PoliticaDeCancelacion | null> => {
    const f = await db
      .selectFrom("politica_de_cancelacion")
      .select(["id", "sucursal_id", "texto"])
      .where("empresa_id", "=", empresa)
      .where("id", "=", id)
      .executeTakeFirst();
    return f === undefined
      ? null
      : {
          id: f.id,
          sucursalId: f.sucursal_id,
          texto: f.texto,
          tramos: await tramosDe(empresa, id),
        };
  };
  return {
    porId,
    async vigente(empresa, sucursalId) {
      const f = await db
        .selectFrom("politica_de_cancelacion")
        .select("id")
        .where("empresa_id", "=", empresa)
        .where("sucursal_id", "=", sucursalId)
        .orderBy("creada_en", "desc")
        .limit(1)
        .executeTakeFirst();
      return f === undefined ? null : porId(empresa, f.id);
    },
    async tramosDeLaEstadia(empresa, estadiaId) {
      const f = await db
        .selectFrom("politica_de_cancelacion as p")
        .innerJoin("estadia as e", (j) =>
          j.onRef("e.empresa_id", "=", "p.empresa_id").onRef("e.sucursal_id", "=", "p.sucursal_id"),
        )
        .select("p.id")
        .where("p.empresa_id", "=", empresa)
        .where("e.id", "=", estadiaId)
        .whereRef("p.creada_en", "<=", "e.creado_en")
        .orderBy("p.creada_en", "desc")
        .limit(1)
        .executeTakeFirst();
      return f === undefined ? [] : tramosDe(empresa, f.id);
    },
    async insertar(empresa, p) {
      await db
        .insertInto("politica_de_cancelacion")
        .values({
          id: p.id,
          empresa_id: empresa,
          sucursal_id: p.sucursalId,
          texto: p.texto,
          creada_por: p.creadaPor,
        })
        .execute();
      await db
        .insertInto("tramo_de_cancelacion")
        .values(
          p.tramos.map((t) => ({
            empresa_id: empresa,
            politica_id: p.id,
            horas_antes: t.horasAntes,
            porcentaje_que_devuelve: t.porcentajeQueSeDevuelve,
            destino_de_lo_no_devuelto: t.destinoDeLoNoDevuelto,
          })),
        )
        .execute();
    },
  };
}
