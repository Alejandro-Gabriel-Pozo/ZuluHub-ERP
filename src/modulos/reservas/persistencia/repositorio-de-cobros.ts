import { sql, type Kysely } from "kysely";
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

/** Un cobro como se lee: con si fue anulado (el cobro no se toca: la anulación es otra fila). */
export type CobroDeEstadiaLeido = CobroDeEstadia &
  Readonly<{
    anulado: boolean;
    /** La caja donde entró la plata ya cerró: ese ingreso no se puede anular. */
    cajaCerrada: boolean;
  }>;

export type AnulacionDeCobro = Readonly<{
  /** El que mandó la pantalla: la clave de idempotencia. */
  id: string;
  sucursalId: string;
  estadiaId: string;
  cobroId: string;
  motivo: string;
  anuladoPor: string;
  anuladoEn: Date;
}>;

export interface RepositorioDeCobros {
  porId(empresa: EmpresaId, id: string): Promise<CobroDeEstadiaLeido | null>;
  /** Los cobros de una estadía, en el orden en que se hicieron. */
  deLaEstadia(empresa: EmpresaId, estadiaId: string): Promise<readonly CobroDeEstadiaLeido[]>;
  /** Una clave repetida choca con `cobro_de_reserva_pkey`: no se pisa. */
  insertar(empresa: EmpresaId, cobro: CobroDeEstadia): Promise<void>;
  /** La anulación con esa clave. */
  anulacionPorId(empresa: EmpresaId, id: string): Promise<AnulacionDeCobro | null>;
  /** Un segundo intento sobre el mismo cobro choca con `anulacion_de_cobro_de_reserva_cobro_uk`. */
  insertarAnulacion(empresa: EmpresaId, anulacion: AnulacionDeCobro): Promise<void>;
}

export function crearRepositorioDeCobros(db: Kysely<ReservasDb>): RepositorioDeCobros {
  const base = (empresa: EmpresaId) =>
    db
      .selectFrom("cobro_de_reserva")
      .select((eb) => [
        eb
          .exists(
            eb
              .selectFrom("anulacion_de_cobro_de_reserva as a")
              .select("a.id")
              .whereRef("a.empresa_id", "=", "cobro_de_reserva.empresa_id")
              .whereRef("a.cobro_id", "=", "cobro_de_reserva.id"),
          )
          .$castTo<boolean>()
          .as("anulado"),
        sql<boolean>`exists (
          select 1 from cobro k
            join movimiento_caja mc on mc.empresa_id = k.empresa_id and mc.id = k.movimiento_id
            join sesion_caja sc on sc.empresa_id = mc.empresa_id and sc.id = mc.sesion_id
           where k.empresa_id = cobro_de_reserva.empresa_id and k.origen_tipo = 'caja.movimiento_de_dinero'
             and k.origen_id = cobro_de_reserva.ingreso_id and sc.estado = 'CERRADA')`.as(
          "caja_cerrada",
        ),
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
  const aCobro = (f: Fila): CobroDeEstadiaLeido => ({
    anulado: f.anulado,
    cajaCerrada: f.caja_cerrada,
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
    async anulacionPorId(empresa, id) {
      const f = await db
        .selectFrom("anulacion_de_cobro_de_reserva")
        .select([
          "id",
          "sucursal_id",
          "estadia_id",
          "cobro_id",
          "motivo",
          "anulado_por",
          "anulado_en",
        ])
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      return f === undefined
        ? null
        : {
            id: f.id,
            sucursalId: f.sucursal_id,
            estadiaId: f.estadia_id,
            cobroId: f.cobro_id,
            motivo: f.motivo,
            anuladoPor: f.anulado_por,
            anuladoEn: f.anulado_en,
          };
    },
    async insertarAnulacion(empresa, a) {
      await db
        .insertInto("anulacion_de_cobro_de_reserva")
        .values({
          id: a.id,
          empresa_id: empresa,
          sucursal_id: a.sucursalId,
          estadia_id: a.estadiaId,
          cobro_id: a.cobroId,
          motivo: a.motivo,
          anulado_por: a.anuladoPor,
          anulado_en: a.anuladoEn,
        })
        .execute();
    },
  };
}
