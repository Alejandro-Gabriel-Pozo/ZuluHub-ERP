import { sql, type Kysely } from "kysely";
import type { ReservasDb } from "./esquema";
import type { Pacto, Renglon, RepositorioDePrecio, TipoDePacto } from "./tipos-de-precio";

export type * from "./tipos-de-precio";

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const COLUMNAS = [
  "id",
  sql<string>`noche::text`.as("noche"),
  "producto_id",
  "clave_de_ocupacion",
  "cantidad",
  sql<string>`importe::text`.as("importe"),
  "origen",
  "tarifa_id",
  "valor_id",
  "origen_del_precio",
  "motivo_de_cortesia",
  "liquidacion_id",
] as const;

type Fila = {
  id: string;
  noche: string;
  producto_id: string;
  clave_de_ocupacion: string | null;
  cantidad: number;
  importe: string;
  origen: string;
  tarifa_id: string | null;
  valor_id: string | null;
  origen_del_precio: string | null;
  motivo_de_cortesia: string | null;
  liquidacion_id: string | null;
};

const aRenglon = (f: Fila): Renglon => ({
  id: f.id,
  noche: f.noche,
  productoId: f.producto_id,
  clave: f.clave_de_ocupacion,
  cantidad: f.cantidad,
  importe: f.importe,
  // La base solo guarda los tres orígenes (`renglon_origen_ck`).
  origen: f.origen as Renglon["origen"],
  tarifaId: f.tarifa_id,
  valorId: f.valor_id,
  origenDelPrecio: f.origen_del_precio,
  motivoDeCortesia: f.motivo_de_cortesia,
  liquidacionId: f.liquidacion_id,
});

export function crearRepositorioDePrecio(db: Kysely<ReservasDb>): RepositorioDePrecio {
  return {
    async pactoPorId(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const f = await db
        .selectFrom("pacto_de_precio")
        .select(["id", "estadia_id", "tipo", "huella"])
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      return f === undefined
        ? null
        : ({
            id: f.id,
            estadiaId: f.estadia_id,
            tipo: f.tipo as TipoDePacto,
            huella: f.huella,
          } satisfies Pacto);
    },
    async insertarPacto(empresa, alta) {
      const fila = await db
        .insertInto("pacto_de_precio")
        .values({
          ...(alta.id === undefined ? {} : { id: alta.id }),
          empresa_id: empresa,
          sucursal_id: alta.sucursalId,
          estadia_id: alta.estadiaId,
          tipo: alta.tipo,
          huella: alta.huella,
          motivo: alta.motivo,
          hecho_por: alta.hechoPor,
          hecho_en: alta.hechoEn,
        })
        .onConflict((oc) => oc.column("id").doNothing())
        .returning("id")
        .executeTakeFirst();
      return fila?.id;
    },
    async insertarRenglones(empresa, estadia, pactoId, renglones) {
      if (renglones.length === 0) return [];
      const filas = await db
        .insertInto("renglon_pactado")
        .values(
          renglones.map((r) => ({
            empresa_id: empresa,
            sucursal_id: estadia.sucursalId,
            estadia_id: estadia.id,
            pacto_id: pactoId,
            noche: r.noche,
            producto_id: r.productoId,
            clave_de_ocupacion: r.clave,
            cantidad: r.cantidad,
            importe: r.importe,
            origen: r.origen,
            tarifa_id: r.tarifaId,
            valor_id: r.valorId,
            origen_del_precio: r.origenDelPrecio,
            motivo_de_cortesia: r.motivoDeCortesia,
          })),
        )
        .returning(COLUMNAS)
        .execute();
      return filas.map(aRenglon);
    },
    async vigentes(empresa, estadiaId) {
      if (!ES_UUID.test(estadiaId)) return [];
      const filas = await db
        .selectFrom("renglon_pactado")
        .select(COLUMNAS)
        .where("empresa_id", "=", empresa)
        .where("estadia_id", "=", estadiaId)
        .where("estado", "=", "VIGENTE")
        .orderBy("noche")
        .orderBy("producto_id")
        .orderBy("clave_de_ocupacion")
        .execute();
      return filas.map(aRenglon);
    },
    async existe(empresa, estadiaId, renglonId) {
      if (!ES_UUID.test(renglonId)) return false;
      const fila = await db
        .selectFrom("renglon_pactado")
        .select("id")
        .where("empresa_id", "=", empresa)
        .where("estadia_id", "=", estadiaId)
        .where("id", "=", renglonId)
        .executeTakeFirst();
      return fila !== undefined;
    },
    async anular(empresa, estadiaId, renglonIds, anulacion) {
      if (renglonIds.length === 0) return 0;
      const filas = await db
        .updateTable("renglon_pactado")
        .set({
          estado: "ANULADO",
          anulado_por_pacto_id: anulacion.pactoId,
          motivo_de_anulacion: anulacion.motivo,
        })
        .where("empresa_id", "=", empresa)
        .where("estadia_id", "=", estadiaId)
        .where("id", "in", [...renglonIds])
        .where("estado", "=", "VIGENTE")
        .returning("id")
        .execute();
      return filas.length;
    },
    async total(empresa, estadiaId) {
      if (!ES_UUID.test(estadiaId)) return null;
      const f = await db
        .selectFrom("renglon_pactado")
        .select(sql<string | null>`sum(importe)::numeric(18,2)::text`.as("total"))
        .where("empresa_id", "=", empresa)
        .where("estadia_id", "=", estadiaId)
        .where("estado", "=", "VIGENTE")
        .executeTakeFirst();
      return f?.total ?? null;
    },
    async quitarImporteSuelto(empresa, estadiaId) {
      await db
        .updateTable("estadia")
        .set({ importe_pactado: null })
        .where("empresa_id", "=", empresa)
        .where("id", "=", estadiaId)
        .where("importe_pactado", "is not", null)
        .execute();
    },
  };
}
