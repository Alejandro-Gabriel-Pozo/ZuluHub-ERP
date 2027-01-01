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
  "no_dormida_por_pacto_id",
  "tipo_vendido_id",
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
  no_dormida_por_pacto_id: string | null;
  tipo_vendido_id: string | null;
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
  noDormidaPorPactoId: f.no_dormida_por_pacto_id,
  tipoVendidoId: f.tipo_vendido_id,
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
            no_dormida_por_pacto_id: r.noDormidaPorPactoId,
            tipo_vendido_id: r.tipoVendidoId,
          })),
        )
        .returning(COLUMNAS)
        .execute();
      return filas.map(aRenglon);
    },
    async vigentesDe(empresa, estadiaIds) {
      const validos = estadiaIds.filter((id) => ES_UUID.test(id));
      const porEstadia = new Map<string, Renglon[]>();
      if (validos.length === 0) return porEstadia;
      const filas = await db
        .selectFrom("renglon_pactado")
        .select([...COLUMNAS, "estadia_id"])
        .where("empresa_id", "=", empresa)
        .where("estadia_id", "in", validos)
        .where("estado", "=", "VIGENTE")
        .orderBy("noche")
        .orderBy("producto_id")
        .orderBy("clave_de_ocupacion")
        .execute();
      for (const f of filas) {
        const lista = porEstadia.get(f.estadia_id) ?? [];
        lista.push(aRenglon(f));
        porEstadia.set(f.estadia_id, lista);
      }
      return porEstadia;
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
    async anuladosAl(empresa, estadiaId, en, motivo) {
      const filas = await db
        .selectFrom("renglon_pactado")
        .select(COLUMNAS)
        .where("empresa_id", "=", empresa)
        .where("estadia_id", "=", estadiaId)
        .where("motivo_de_anulacion", "=", motivo)
        .where("anulado_por_pacto_id", "in", (eb) =>
          eb
            .selectFrom("pacto_de_precio")
            .select("id")
            .where("empresa_id", "=", empresa)
            .where("estadia_id", "=", estadiaId)
            .where("hecho_en", "=", en),
        )
        .orderBy("noche")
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
    async marcarNoDormidas(empresa, estadiaId, renglonIds, pactoId) {
      if (renglonIds.length === 0) return 0;
      const filas = await db
        .updateTable("renglon_pactado")
        .set({ no_dormida_por_pacto_id: pactoId })
        .where("empresa_id", "=", empresa)
        .where("estadia_id", "=", estadiaId)
        .where("id", "in", [...renglonIds])
        .where("estado", "=", "VIGENTE")
        .where("no_dormida_por_pacto_id", "is", null)
        .returning("id")
        .execute();
      return filas.length;
    },
    async productosQueTuvo(empresa, estadiaId) {
      const filas = await db
        .selectFrom("renglon_pactado")
        .select("producto_id")
        .distinct()
        .where("empresa_id", "=", empresa)
        .where("estadia_id", "=", estadiaId)
        .execute();
      return filas.map((f) => f.producto_id);
    },

    async productoAnulado(empresa, estadiaId) {
      const f = await db
        .selectFrom("renglon_pactado")
        .select("producto_id")
        .where("empresa_id", "=", empresa)
        .where("estadia_id", "=", estadiaId)
        .where("estado", "=", "ANULADO")
        .where((eb) =>
          eb.or([
            eb("clave_de_ocupacion", "is", null),
            eb("clave_de_ocupacion", "not in", ["INCLUIDO", "MENOR_INCLUIDO"]),
          ]),
        )
        .orderBy("creado_en", "desc")
        .orderBy("id", "desc")
        .limit(1)
        .executeTakeFirst();
      return f?.producto_id ?? null;
    },
    async estadiasSinPrecio(empresa, sucursalId) {
      const filas = await sql<{
        estadia_id: string;
        reserva_id: string;
        habitacion: string;
        titular: string;
        entrada: string;
        salida: string;
      }>`
        select e.id as estadia_id, e.reserva_id, r.nombre as habitacion, e.titular, e.entrada::text as entrada, e.salida::text as salida
          from estadia e
          join recurso r on r.id = e.recurso_id and r.empresa_id = e.empresa_id
         where e.empresa_id = ${empresa} and e.sucursal_id = ${sucursalId}
           and e.estado in ('CONFIRMADA', 'EN_CASA') and e.importe_pactado is null and e.reserva_id is not null
           and (select count(distinct v.noche) from renglon_pactado v
                 where v.empresa_id = e.empresa_id and v.estadia_id = e.id and v.estado = 'VIGENTE'
                   and v.noche >= e.entrada and v.noche < e.salida) < e.salida - e.entrada
         order by e.entrada, r.nombre, e.id`.execute(db);
      return filas.rows.map((f) => ({
        estadiaId: f.estadia_id,
        reservaId: f.reserva_id,
        habitacion: f.habitacion,
        titular: f.titular,
        entrada: f.entrada,
        salida: f.salida,
      }));
    },
    async cortesias(empresa, sucursales, desde, hasta) {
      if (sucursales !== null && sucursales.length === 0) return [];
      const jornada = sql<string>`fecha_de_negocio(p.hecho_en, e.zona_horaria, s.hora_de_corte)`;
      let consulta = db
        .withTables<{
          empresa: { id: string; zona_horaria: string };
          sucursal: { id: string; empresa_id: string; hora_de_corte: string };
        }>()
        .selectFrom("renglon_pactado as r")
        .innerJoin("pacto_de_precio as p", (join) =>
          join.onRef("p.id", "=", "r.pacto_id").onRef("p.empresa_id", "=", "r.empresa_id"),
        )
        .innerJoin("empresa as e", "e.id", "r.empresa_id")
        .innerJoin("sucursal as s", (join) =>
          join.onRef("s.id", "=", "r.sucursal_id").onRef("s.empresa_id", "=", "r.empresa_id"),
        )
        .select([
          sql<string>`${jornada}::text`.as("dia"),
          "p.hecho_por as persona_id",
          "r.sucursal_id as sucursal_id",
          "r.estadia_id as estadia_id",
          sql<string>`r.noche::text`.as("noche"),
          "r.motivo_de_cortesia as motivo",
          "r.estado as estado",
        ])
        .where("r.empresa_id", "=", empresa)
        .where("r.motivo_de_cortesia", "is not", null)
        // Las copias que hace un cambio de la estadía conservan el motivo: la cortesía es de quien la dio, no de quien reprogramó.
        .where("p.tipo", "in", ["PACTAR", "AJUSTAR"])
        .where(jornada, ">=", sql<string>`${desde}::date`)
        .where(jornada, "<=", sql<string>`${hasta}::date`);
      if (sucursales !== null) consulta = consulta.where("r.sucursal_id", "in", sucursales);
      const filas = await consulta
        .orderBy("dia")
        .orderBy("p.hecho_por")
        .orderBy("r.noche")
        .orderBy("r.id")
        .execute();
      return filas.map((f) => ({
        dia: f.dia,
        personaId: f.persona_id,
        sucursalId: f.sucursal_id,
        estadiaId: f.estadia_id,
        noche: f.noche,
        motivo: f.motivo as string,
        vigente: f.estado === "VIGENTE",
      }));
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
    async totalPorNoche(empresa, estadia) {
      // Las noches de la estadía se cuentan con enteros (sin husos) y se suman las que tengan renglones fuera de ese rango, para no esconderlas.
      const filas = await sql<{ noche: string; total: string | null; regalable: boolean }>`
        with vigentes as (
          select noche, importe from renglon_pactado
           where empresa_id = ${empresa} and estadia_id = ${estadia.id} and estado = 'VIGENTE'
        ), noches as (
          select ${estadia.entrada}::date + g as noche
            from generate_series(0, ${estadia.salida}::date - ${estadia.entrada}::date - 1) as g
          union
          select noche from vigentes
        )
        select n.noche::text as noche, sum(v.importe)::numeric(18,2)::text as total,
               coalesce(sum(v.importe) > 0, true) as regalable
          from noches n left join vigentes v on v.noche = n.noche
         group by n.noche
         order by n.noche`.execute(db);
      return filas.rows;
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
