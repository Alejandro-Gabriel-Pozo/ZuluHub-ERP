import { sql, type Kysely } from "kysely";
import type { ReservasDb } from "./esquema";
import type { Cargo, Cuenta, OrigenDelCargo, RepositorioDeCuenta } from "./tipos-de-cuenta";

export type * from "./tipos-de-cuenta";

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const COLUMNAS = ["id", "sucursal_id", "responsable_parte_id", "estado"] as const;

type Fila = { id: string; sucursal_id: string; responsable_parte_id: string; estado: string };

const aCuenta = (f: Fila): Cuenta => ({
  id: f.id,
  sucursalId: f.sucursal_id,
  responsableParteId: f.responsable_parte_id,
  // La base solo guarda los dos estados (`folio_estado_ck`).
  estado: f.estado as Cuenta["estado"],
});

export function crearRepositorioDeCuenta(db: Kysely<ReservasDb>): RepositorioDeCuenta {
  const cuentas = (empresa: string) =>
    db.selectFrom("folio").select(COLUMNAS).where("empresa_id", "=", empresa);
  const cargosDe = (empresa: string) =>
    db
      .selectFrom("cargo_de_folio as c")
      .leftJoin("renglon_pactado as r", (join) =>
        join.onRef("r.id", "=", "c.renglon_id").onRef("r.empresa_id", "=", "c.empresa_id"),
      )
      .select([
        "c.id as id",
        "c.origen as origen",
        "c.estadia_id as estadia_id",
        "c.renglon_id as renglon_id",
        "c.producto_id as producto_id",
        "c.ticket_id as ticket_id",
        "c.folio_id as folio_id",
        sql<string | null>`r.noche::text`.as("noche"),
        "r.clave_de_ocupacion as clave",
        sql<string>`c.importe::text`.as("importe"),
        sql<string>`c.fecha_negocio::text`.as("fecha_negocio"),
        "c.anula_cargo_id as anula_cargo_id",
        "c.anulado_por_id as anulado_por_id",
      ])
      .where("c.empresa_id", "=", empresa);
  type FilaDeCargo = Awaited<ReturnType<ReturnType<typeof cargosDe>["execute"]>>[number];
  const aCargo = (f: FilaDeCargo): Cargo => ({
    id: f.id,
    origen: f.origen as OrigenDelCargo,
    estadiaId: f.estadia_id,
    renglonId: f.renglon_id,
    productoId: f.producto_id,
    noche: f.noche,
    clave: f.clave,
    ticketId: f.ticket_id,
    importe: f.importe,
    fechaNegocio: f.fecha_negocio,
    anulaCargoId: f.anula_cargo_id,
    anuladoPorId: f.anulado_por_id,
  });
  return {
    async principalesDe(empresa, estadiaIds) {
      const validos = estadiaIds.filter((id) => ES_UUID.test(id));
      if (validos.length === 0) return new Map();
      const vinculos = await db
        .selectFrom("vinculo_folio_estadia")
        .select(["estadia_id", "folio_id"])
        .where("empresa_id", "=", empresa)
        .where("estadia_id", "in", validos)
        .where("principal", "=", true)
        .execute();
      if (vinculos.length === 0) return new Map();
      const filas = await cuentas(empresa)
        .where(
          "id",
          "in",
          vinculos.map((v) => v.folio_id),
        )
        .execute();
      const porId = new Map(filas.map((f) => [f.id, aCuenta(f)]));
      return new Map(
        vinculos.flatMap((v) => {
          const cuenta = porId.get(v.folio_id);
          return cuenta === undefined ? [] : [[v.estadia_id, cuenta] as const];
        }),
      );
    },
    async principalDe(empresa, estadiaId) {
      if (!ES_UUID.test(estadiaId)) return null;
      const vinculo = await db
        .selectFrom("vinculo_folio_estadia")
        .select("folio_id")
        .where("empresa_id", "=", empresa)
        .where("estadia_id", "=", estadiaId)
        .where("principal", "=", true)
        .executeTakeFirst();
      if (vinculo === undefined) return null;
      const f = await cuentas(empresa).where("id", "=", vinculo.folio_id).executeTakeFirst();
      return f === undefined ? null : aCuenta(f);
    },
    async porId(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const f = await cuentas(empresa).where("id", "=", id).executeTakeFirst();
      return f === undefined ? null : aCuenta(f);
    },
    async bloquear(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const f = await cuentas(empresa).where("id", "=", id).forUpdate().executeTakeFirst();
      return f === undefined ? null : aCuenta(f);
    },
    async abrir(empresa, estadiaId, alta) {
      const fila = await db
        .insertInto("folio")
        .values({
          ...(alta.id === undefined ? {} : { id: alta.id }),
          empresa_id: empresa,
          sucursal_id: alta.sucursalId,
          responsable_parte_id: alta.responsableParteId,
          abierto_por: alta.abiertaPor,
          abierto_en: alta.abiertaEn,
        })
        .onConflict((oc) => oc.column("id").doNothing())
        .returning(COLUMNAS)
        .executeTakeFirst();
      if (fila === undefined) return undefined;
      await db
        .insertInto("vinculo_folio_estadia")
        .values({
          empresa_id: empresa,
          sucursal_id: alta.sucursalId,
          folio_id: fila.id,
          estadia_id: estadiaId,
          principal: true,
        })
        .execute();
      return aCuenta(fila);
    },
    async liquidacionPorId(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const f = await db
        .selectFrom("liquidacion")
        .select(["estadia_id", "huella"])
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      return f === undefined ? null : { estadiaId: f.estadia_id, huella: f.huella };
    },
    async insertarLiquidacion(empresa, alta) {
      const fila = await db
        .insertInto("liquidacion")
        .values({
          ...(alta.id === undefined ? {} : { id: alta.id }),
          empresa_id: empresa,
          sucursal_id: alta.sucursalId,
          folio_id: alta.cuentaId,
          estadia_id: alta.estadiaId,
          huella: alta.huella,
          hecha_por: alta.hechaPor,
          hecha_en: alta.hechaEn,
        })
        .onConflict((oc) => oc.column("id").doNothing())
        .returning("id")
        .executeTakeFirst();
      return fila?.id;
    },
    async marcarRenglones(empresa, estadiaId, renglonIds, liquidacionId) {
      const filas = await db
        .updateTable("renglon_pactado")
        .set({ liquidacion_id: liquidacionId })
        .where("empresa_id", "=", empresa)
        .where("estadia_id", "=", estadiaId)
        .where("id", "in", [...renglonIds])
        .where("estado", "=", "VIGENTE")
        .where("liquidacion_id", "is", null)
        .returning("id")
        .execute();
      return filas.length;
    },
    async insertarCargo(empresa, alta) {
      const fila = await db
        .insertInto("cargo_de_folio")
        .values({
          empresa_id: empresa,
          sucursal_id: alta.sucursalId,
          folio_id: alta.cuentaId,
          origen: alta.origen,
          estadia_id: alta.estadiaId,
          renglon_id: alta.renglonId,
          producto_id: alta.productoId,
          ticket_id: alta.ticketId,
          importe: alta.importe,
          cargado_por: alta.cargadoPor,
          cargado_en: alta.cargadoEn,
          anula_cargo_id: alta.anulaCargoId,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      return fila.id;
    },
    async marcarAnulado(empresa, cargoId, inversoId) {
      const fila = await db
        .updateTable("cargo_de_folio")
        .set({ anulado_por_id: inversoId })
        .where("empresa_id", "=", empresa)
        .where("id", "=", cargoId)
        .where("anulado_por_id", "is", null)
        .returning("id")
        .executeTakeFirst();
      return fila !== undefined;
    },
    async cargoVivoDe(empresa, renglonId) {
      const f = await cargosDe(empresa)
        .where("c.renglon_id", "=", renglonId)
        .where("c.anula_cargo_id", "is", null)
        .where("c.anulado_por_id", "is", null)
        .executeTakeFirst();
      return f === undefined ? null : aCargo(f);
    },
    async cargoVivoDeTicket(empresa, ticketId) {
      const f = await cargosDe(empresa)
        .where("c.ticket_id", "=", ticketId)
        .where("c.anula_cargo_id", "is", null)
        .where("c.anulado_por_id", "is", null)
        .executeTakeFirst();
      return f === undefined ? null : { ...aCargo(f), cuentaId: f.folio_id };
    },
    async permiteConsumos(empresa, estadiaId) {
      const f = await db
        .selectFrom("estadia")
        .select("permite_consumos")
        .where("empresa_id", "=", empresa)
        .where("id", "=", estadiaId)
        .executeTakeFirst();
      return f?.permite_consumos ?? null;
    },
    async fijarPermisoDeConsumos(empresa, estadiaId, permite) {
      await db
        .updateTable("estadia")
        .set({ permite_consumos: permite })
        .where("empresa_id", "=", empresa)
        .where("id", "=", estadiaId)
        .execute();
    },
    async cargos(empresa, cuentaId) {
      const filas = await cargosDe(empresa)
        .where("c.folio_id", "=", cuentaId)
        .orderBy("r.noche")
        .orderBy("c.creado_en")
        .orderBy("c.id")
        .execute();
      return filas.map(aCargo);
    },
    async sumasDeLosCargos(empresa, cuentaIds) {
      const validos = cuentaIds.filter((id) => ES_UUID.test(id));
      if (validos.length === 0) return new Map();
      const filas = await db
        .selectFrom("cargo_de_folio")
        .select([
          "folio_id",
          sql<string>`coalesce(sum(importe), 0)::numeric(18,2)::text`.as("suma"),
        ])
        .where("empresa_id", "=", empresa)
        .where("folio_id", "in", validos)
        .groupBy("folio_id")
        .execute();
      return new Map(filas.map((f) => [f.folio_id, f.suma]));
    },
    async sumaDeLosCargos(empresa, cuentaId) {
      const f = await db
        .selectFrom("cargo_de_folio")
        .select(sql<string>`coalesce(sum(importe), 0)::numeric(18,2)::text`.as("suma"))
        .where("empresa_id", "=", empresa)
        .where("folio_id", "=", cuentaId)
        .executeTakeFirstOrThrow();
      return f.suma;
    },
  };
}
