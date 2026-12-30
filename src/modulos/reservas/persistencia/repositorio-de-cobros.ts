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

export type ResolucionDeSena = Readonly<{
  /** El que mandó la pantalla: la clave de idempotencia. */
  id: string;
  sucursalId: string;
  estadiaId: string;
  cobroId: string;
  tipo: "RETENCION" | "A_FAVOR";
  /** Texto decimal en pesos. */
  importe: string;
  propuesto: string;
  motivo: string | null;
  /** El cargo de la penalidad; `null` en A_FAVOR. */
  asientoId: string | null;
  huella: string;
  resueltoPor: string;
  resueltoEn: Date;
}>;

export type ResolucionDeSenaLeida = ResolucionDeSena & Readonly<{ anulada: boolean }>;

export type AnulacionDeResolucion = Readonly<{
  id: string;
  resolucionId: string;
  asientoId: string | null;
  motivo: string;
  anuladoPor: string;
  anuladoEn: Date;
}>;

export interface RepositorioDeCobros {
  resolucionPorId(empresa: EmpresaId, id: string): Promise<ResolucionDeSenaLeida | null>;
  /** Las resoluciones de una estadía, anuladas incluidas. */
  resolucionesDeLaEstadia(
    empresa: EmpresaId,
    estadiaId: string,
  ): Promise<readonly ResolucionDeSenaLeida[]>;
  insertarResolucion(empresa: EmpresaId, resolucion: ResolucionDeSena): Promise<void>;
  anulacionDeResolucionPorId(empresa: EmpresaId, id: string): Promise<AnulacionDeResolucion | null>;
  insertarAnulacionDeResolucion(
    empresa: EmpresaId,
    anulacion: AnulacionDeResolucion,
  ): Promise<void>;
  porId(empresa: EmpresaId, id: string): Promise<CobroDeEstadiaLeido | null>;
  /** Los cobros de una estadía, en el orden en que se hicieron. */
  deLaEstadia(empresa: EmpresaId, estadiaId: string): Promise<readonly CobroDeEstadiaLeido[]>;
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
  const resoluciones = (empresa: EmpresaId) =>
    db
      .selectFrom("resolucion_de_sena")
      .select((eb) => [
        eb
          .exists(
            eb
              .selectFrom("anulacion_de_resolucion_de_sena as a")
              .select("a.id")
              .whereRef("a.empresa_id", "=", "resolucion_de_sena.empresa_id")
              .whereRef("a.resolucion_id", "=", "resolucion_de_sena.id"),
          )
          .$castTo<boolean>()
          .as("anulada"),
        "id",
        "sucursal_id",
        "estadia_id",
        "cobro_id",
        "tipo",
        sql<string>`importe::text`.as("importe"),
        sql<string>`propuesto::text`.as("propuesto"),
        "motivo",
        "asiento_id",
        "huella",
        "resuelto_por",
        "resuelto_en",
      ])
      .where("empresa_id", "=", empresa);
  type FilaResuelta = Awaited<ReturnType<ReturnType<typeof resoluciones>["execute"]>>[number];
  const aResolucion = (f: FilaResuelta): ResolucionDeSenaLeida => ({
    anulada: f.anulada,
    id: f.id,
    sucursalId: f.sucursal_id,
    estadiaId: f.estadia_id,
    cobroId: f.cobro_id,
    tipo: f.tipo,
    importe: f.importe,
    propuesto: f.propuesto,
    motivo: f.motivo,
    asientoId: f.asiento_id,
    huella: f.huella,
    resueltoPor: f.resuelto_por,
    resueltoEn: f.resuelto_en,
  });
  return {
    async resolucionPorId(empresa, id) {
      const f = await resoluciones(empresa).where("id", "=", id).executeTakeFirst();
      return f === undefined ? null : aResolucion(f);
    },
    async resolucionesDeLaEstadia(empresa, estadiaId) {
      const filas = await resoluciones(empresa)
        .where("estadia_id", "=", estadiaId)
        .orderBy("resuelto_en")
        .orderBy("id")
        .execute();
      return filas.map(aResolucion);
    },
    async insertarResolucion(empresa, r) {
      await db
        .insertInto("resolucion_de_sena")
        .values({
          id: r.id,
          empresa_id: empresa,
          sucursal_id: r.sucursalId,
          estadia_id: r.estadiaId,
          cobro_id: r.cobroId,
          tipo: r.tipo,
          importe: r.importe,
          propuesto: r.propuesto,
          motivo: r.motivo,
          asiento_id: r.asientoId,
          huella: r.huella,
          resuelto_por: r.resueltoPor,
          resuelto_en: r.resueltoEn,
        })
        .execute();
    },
    async anulacionDeResolucionPorId(empresa, id) {
      const f = await db
        .selectFrom("anulacion_de_resolucion_de_sena")
        .select(["id", "resolucion_id", "asiento_id", "motivo", "anulado_por", "anulado_en"])
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      return f === undefined
        ? null
        : {
            id: f.id,
            resolucionId: f.resolucion_id,
            asientoId: f.asiento_id,
            motivo: f.motivo,
            anuladoPor: f.anulado_por,
            anuladoEn: f.anulado_en,
          };
    },
    async insertarAnulacionDeResolucion(empresa, a) {
      await db
        .insertInto("anulacion_de_resolucion_de_sena")
        .values({
          id: a.id,
          empresa_id: empresa,
          resolucion_id: a.resolucionId,
          asiento_id: a.asientoId,
          motivo: a.motivo,
          anulado_por: a.anuladoPor,
          anulado_en: a.anuladoEn,
        })
        .execute();
    },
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
