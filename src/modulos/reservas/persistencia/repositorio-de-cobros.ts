import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ReservasDb } from "./esquema";

export type CobroDeEstadia = Readonly<{
  /** El que mandó la pantalla: la clave de idempotencia. */
  id: string;
  sucursalId: string;
  estadiaId: string;
  clienteId: string;
  ingresoId: string;
  asientoId: string;
  huella: string;
  cobradoPor: string;
  cobradoEn: Date;
}>;

export interface RepositorioDeCobros {
  porId(empresa: EmpresaId, id: string): Promise<CobroDeEstadia | null>;
  /** Los cobros de una estadía, en el orden en que se hicieron. */
  deLaEstadia(empresa: EmpresaId, estadiaId: string): Promise<readonly CobroDeEstadia[]>;
  /** Una clave repetida choca con `cobro_de_reserva_pkey`: no se pisa. */
  insertar(empresa: EmpresaId, cobro: CobroDeEstadia): Promise<void>;
}

export function crearRepositorioDeCobros(db: Kysely<ReservasDb>): RepositorioDeCobros {
  const base = (empresa: EmpresaId) =>
    db
      .selectFrom("cobro_de_reserva")
      .select([
        "id",
        "sucursal_id",
        "estadia_id",
        "cliente_parte_id",
        "ingreso_id",
        "asiento_id",
        "huella",
        "cobrado_por",
        "cobrado_en",
      ])
      .where("empresa_id", "=", empresa);
  type Fila = Awaited<ReturnType<ReturnType<typeof base>["execute"]>>[number];
  const aCobro = (f: Fila): CobroDeEstadia => ({
    id: f.id,
    sucursalId: f.sucursal_id,
    estadiaId: f.estadia_id,
    clienteId: f.cliente_parte_id,
    ingresoId: f.ingreso_id,
    asientoId: f.asiento_id,
    huella: f.huella,
    cobradoPor: f.cobrado_por,
    cobradoEn: f.cobrado_en,
  });
  return {
    async porId(empresa, id) {
      const f = await base(empresa).where("id", "=", id).executeTakeFirst();
      return f === undefined ? null : aCobro(f);
    },
    async deLaEstadia(empresa, estadiaId) {
      const filas = await base(empresa)
        .where("estadia_id", "=", estadiaId)
        .orderBy("cobrado_en")
        .orderBy("id")
        .execute();
      return filas.map(aCobro);
    },
    async insertar(empresa, c) {
      await db
        .insertInto("cobro_de_reserva")
        .values({
          id: c.id,
          empresa_id: empresa,
          sucursal_id: c.sucursalId,
          estadia_id: c.estadiaId,
          cliente_parte_id: c.clienteId,
          ingreso_id: c.ingresoId,
          asiento_id: c.asientoId,
          huella: c.huella,
          cobrado_por: c.cobradoPor,
          cobrado_en: c.cobradoEn,
        })
        .execute();
    },
  };
}
