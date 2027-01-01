import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ReservasDb } from "./esquema";
import {
  crearRepositorioDeResoluciones,
  type RepositorioDeResoluciones,
} from "./repositorio-de-resoluciones";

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
    /** Lo que la cuenta del cliente todavía tiene sin usar de este cobro (texto decimal); baja al devolverlo o al descontarlo de una factura o una deuda. */
    libreEnLaCuenta: string;
    /** `PAGO`: cobrado al salir; no es una seña (0311). */
    tipo: "SENA" | "PAGO";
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

export type DevolucionDeCobro = Readonly<{
  /** El que mandó la pantalla: la clave de idempotencia. */
  id: string;
  sucursalId: string;
  estadiaId: string;
  cobroId: string;
  /** La salida de Caja: de ahí sale el importe. */
  movimientoDeDineroId: string;
  asientoId: string;
  motivo: string;
  huella: string;
  devueltoPor: string;
  devueltoEn: Date;
}>;

export interface RepositorioDeCobros extends RepositorioDeResoluciones {
  porId(empresa: EmpresaId, id: string): Promise<CobroDeEstadiaLeido | null>;
  /** Los cobros de una estadía, en el orden en que se hicieron. */
  deLaEstadia(empresa: EmpresaId, estadiaId: string): Promise<readonly CobroDeEstadiaLeido[]>;
  /** `deLaEstadia` y `devolucionesDeLaEstadia` de varias estadías en una lectura cada una, en el mismo orden. */
  deLasEstadias(
    empresa: EmpresaId,
    estadiaIds: readonly string[],
  ): Promise<readonly CobroDeEstadiaLeido[]>;
  devolucionesDeLasEstadias(
    empresa: EmpresaId,
    estadiaIds: readonly string[],
  ): Promise<readonly DevolucionDeCobro[]>;
  /** Una clave repetida choca con `cobro_de_reserva_pkey`: no se pisa. */
  insertar(empresa: EmpresaId, cobro: CobroDeEstadia): Promise<void>;
  /** La anulación con esa clave. */
  anulacionPorId(empresa: EmpresaId, id: string): Promise<AnulacionDeCobro | null>;
  /** Un segundo intento sobre el mismo cobro choca con `anulacion_de_cobro_de_reserva_cobro_uk`. */
  insertarAnulacion(empresa: EmpresaId, anulacion: AnulacionDeCobro): Promise<void>;
  /** La devolución con esa clave. */
  devolucionPorId(empresa: EmpresaId, id: string): Promise<DevolucionDeCobro | null>;
  /** Las devoluciones de los cobros de una estadía. */
  devolucionesDeLaEstadia(
    empresa: EmpresaId,
    estadiaId: string,
  ): Promise<readonly DevolucionDeCobro[]>;
  insertarDevolucion(empresa: EmpresaId, devolucion: DevolucionDeCobro): Promise<void>;
  /** De estos ingresos de dinero de Caja, cuáles son cobros de una estadía (anulados o no). Solo lectura. */
  ingresosConCobro(empresa: EmpresaId, ingresoIds: readonly string[]): Promise<ReadonlySet<string>>;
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
        sql<string>`(select (s.tope - s.importe_imputado)::text from saldo_de_asiento s
          where s.empresa_id = cobro_de_reserva.empresa_id and s.asiento_id = cobro_de_reserva.asiento_id)`.as(
          "libre_en_la_cuenta",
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
        "tipo",
      ])
      .where("empresa_id", "=", empresa);
  type Fila = Awaited<ReturnType<ReturnType<typeof base>["execute"]>>[number];
  const aCobro = (f: Fila): CobroDeEstadiaLeido => ({
    anulado: f.anulado,
    cajaCerrada: f.caja_cerrada,
    libreEnLaCuenta: f.libre_en_la_cuenta,
    tipo: f.tipo,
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
  const devoluciones = (empresa: EmpresaId) =>
    db
      .selectFrom("devolucion_de_cobro_de_reserva")
      .select([
        "id",
        "sucursal_id",
        "estadia_id",
        "cobro_id",
        "movimiento_de_dinero_id",
        "asiento_id",
        "motivo",
        "huella",
        "devuelto_por",
        "devuelto_en",
      ])
      .where("empresa_id", "=", empresa);
  type FilaDevuelta = Awaited<ReturnType<ReturnType<typeof devoluciones>["execute"]>>[number];
  const aDevolucion = (f: FilaDevuelta): DevolucionDeCobro => ({
    id: f.id,
    sucursalId: f.sucursal_id,
    estadiaId: f.estadia_id,
    cobroId: f.cobro_id,
    movimientoDeDineroId: f.movimiento_de_dinero_id,
    asientoId: f.asiento_id,
    motivo: f.motivo,
    huella: f.huella,
    devueltoPor: f.devuelto_por,
    devueltoEn: f.devuelto_en,
  });
  return {
    ...crearRepositorioDeResoluciones(db),
    async ingresosConCobro(empresa, ingresoIds) {
      if (ingresoIds.length === 0) return new Set<string>();
      const filas = await db
        .selectFrom("cobro_de_reserva")
        .select("ingreso_id")
        .where("empresa_id", "=", empresa)
        .where("ingreso_id", "in", [...ingresoIds])
        .execute();
      return new Set(filas.map((f) => f.ingreso_id));
    },
    async devolucionPorId(empresa, id) {
      const f = await devoluciones(empresa).where("id", "=", id).executeTakeFirst();
      return f === undefined ? null : aDevolucion(f);
    },
    async devolucionesDeLaEstadia(empresa, estadiaId) {
      const filas = await devoluciones(empresa)
        .where("estadia_id", "=", estadiaId)
        .orderBy("devuelto_en")
        .orderBy("id")
        .execute();
      return filas.map(aDevolucion);
    },
    async insertarDevolucion(empresa, d) {
      await db
        .insertInto("devolucion_de_cobro_de_reserva")
        .values({
          id: d.id,
          empresa_id: empresa,
          sucursal_id: d.sucursalId,
          estadia_id: d.estadiaId,
          cobro_id: d.cobroId,
          movimiento_de_dinero_id: d.movimientoDeDineroId,
          asiento_id: d.asientoId,
          motivo: d.motivo,
          huella: d.huella,
          devuelto_por: d.devueltoPor,
          devuelto_en: d.devueltoEn,
        })
        .execute();
    },
    async porId(empresa, id) {
      const f = await base(empresa).where("id", "=", id).executeTakeFirst();
      return f === undefined ? null : aCobro(f);
    },
    async deLasEstadias(empresa, estadiaIds) {
      if (estadiaIds.length === 0) return [];
      const filas = await base(empresa)
        .where("estadia_id", "in", [...estadiaIds])
        .orderBy("cobrado_en")
        .orderBy("id")
        .execute();
      return filas.map(aCobro);
    },
    async devolucionesDeLasEstadias(empresa, estadiaIds) {
      if (estadiaIds.length === 0) return [];
      const filas = await devoluciones(empresa)
        .where("estadia_id", "in", [...estadiaIds])
        .orderBy("devuelto_en")
        .orderBy("id")
        .execute();
      return filas.map(aDevolucion);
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
