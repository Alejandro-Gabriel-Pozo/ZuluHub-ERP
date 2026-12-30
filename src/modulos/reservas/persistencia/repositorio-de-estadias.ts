import { sql, type Kysely, type UpdateObject } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import { esEstadoDeEstadia, type EstadoDeEstadia } from "../dominio/estadias";
import type { ReservasDb } from "./esquema";
import { crearRepositorioDeEstadiasCliente } from "./repositorio-de-estadias-cliente";
import type { Estadia, EstadiaParaResolver, RepositorioDeEstadias } from "./tipos-de-estadias";

export type {
  AltaDeEstadia,
  AltaDeOcupacionDeEstadia,
  DatosDeLaEstadia,
  Estadia,
  EstadiaDeLaLista,
  EstadiaParaResolver,
  FiltroDeEstadias,
  MotivoDeLiberacionDeEstadia,
  OcupacionDeEstadia,
  RepositorioDeEstadias,
  ResultadoDeVincularEstadia,
  ResultadoDeVincularLasDeLaReserva,
} from "./tipos-de-estadias";

/** El conjunto de estados de una estadía, para quien filtra sin importar el dominio (las consultas no lo importan). */
export { esEstadoDeEstadia, type EstadoDeEstadia };

const COLUMNAS = [
  "id",
  "sucursal_id",
  "recurso_id",
  sql<string>`entrada::text`.as("entrada"),
  sql<string>`salida::text`.as("salida"),
  "titular",
  "telefono",
  "email",
  "documento_tipo",
  "documento_numero",
  "adultos",
  "menores",
  sql<string | null>`importe_pactado::text`.as("importe_pactado"),
  "nota",
  "armado_id",
  "cama_id",
  "reserva_id",
  "parte_id",
  "estado",
  "creada_por",
  "motivo_de_cancelacion",
  "version",
] as const;

type Fila = {
  id: string;
  sucursal_id: string;
  recurso_id: string;
  entrada: string;
  salida: string;
  titular: string;
  telefono: string | null;
  email: string | null;
  documento_tipo: string | null;
  documento_numero: string | null;
  adultos: number;
  menores: number;
  importe_pactado: string | null;
  nota: string | null;
  armado_id: string | null;
  cama_id: string | null;
  reserva_id: string | null;
  parte_id: string | null;
  estado: string;
  creada_por: string;
  motivo_de_cancelacion: string | null;
  version: number;
};

const aEstadia = (f: Fila): Estadia => {
  // La base solo guarda uno de los cinco estados (`estadia_estado_ck`): otro valor sería una base corrupta, y no se disfraza.
  if (!esEstadoDeEstadia(f.estado)) throw new Error(`estado de estadía desconocido: ${f.estado}`);
  return {
    id: f.id,
    sucursalId: f.sucursal_id,
    habitacionId: f.recurso_id,
    entrada: f.entrada,
    salida: f.salida,
    titular: f.titular,
    telefono: f.telefono,
    email: f.email,
    documentoTipo: f.documento_tipo,
    documentoNumero: f.documento_numero,
    adultos: f.adultos,
    menores: f.menores,
    importePactado: f.importe_pactado,
    nota: f.nota,
    armadoId: f.armado_id,
    camaId: f.cama_id,
    reservaId: f.reserva_id,
    parteId: f.parte_id,
    estado: f.estado,
    creadaPor: f.creada_por,
    motivoDeCancelacion: f.motivo_de_cancelacion,
    version: f.version,
  };
};

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function crearRepositorioDeEstadias(db: Kysely<ReservasDb>): RepositorioDeEstadias {
  const base = (empresa: EmpresaId) =>
    db.selectFrom("estadia").select(COLUMNAS).where("empresa_id", "=", empresa);
  /** La estadía con su habitación y sus noches, sin filtros. */
  const deLaLista = (empresa: EmpresaId) =>
    db
      .selectFrom("estadia as e")
      .innerJoin("recurso as r", (join) =>
        join
          .onRef("r.id", "=", "e.recurso_id")
          .onRef("r.empresa_id", "=", "e.empresa_id")
          .onRef("r.sucursal_id", "=", "e.sucursal_id"),
      )
      .select([
        "e.id as id",
        "e.sucursal_id as sucursal_id",
        "e.recurso_id as recurso_id",
        sql<string>`e.entrada::text`.as("entrada"),
        sql<string>`e.salida::text`.as("salida"),
        "e.titular as titular",
        "e.telefono as telefono",
        "e.email as email",
        "e.documento_tipo as documento_tipo",
        "e.documento_numero as documento_numero",
        "e.adultos as adultos",
        "e.menores as menores",
        sql<string | null>`e.importe_pactado::text`.as("importe_pactado"),
        "e.nota as nota",
        "e.armado_id as armado_id",
        "e.cama_id as cama_id",
        "e.reserva_id as reserva_id",
        "e.parte_id as parte_id",
        "e.estado as estado",
        "e.creada_por as creada_por",
        "e.motivo_de_cancelacion as motivo_de_cancelacion",
        "e.version as version",
        "r.nombre as habitacion",
        sql<number>`(e.salida - e.entrada)::int`.as("noches"),
      ])
      .where("e.empresa_id", "=", empresa);
  /** Un cambio de estado: solo si la estadía está en el estado de partida (el disparador de la base impone además qué cambia). */
  const transicion = async (
    empresa: EmpresaId,
    id: string,
    desde: EstadoDeEstadia,
    cambio: UpdateObject<ReservasDb, "estadia", "estadia">,
  ): Promise<Estadia | null> => {
    const fila = await db
      .updateTable("estadia")
      .set(cambio)
      .where("empresa_id", "=", empresa)
      .where("id", "=", id)
      .where("estado", "=", desde)
      .returning(COLUMNAS)
      .executeTakeFirst();
    return fila === undefined ? null : aEstadia(fila);
  };
  return {
    ...crearRepositorioDeEstadiasCliente(db),
    async insertar(empresa, alta) {
      const fila = await db
        .insertInto("estadia")
        .values({
          id: alta.id,
          empresa_id: empresa,
          sucursal_id: alta.sucursalId,
          recurso_id: alta.habitacionId,
          entrada: alta.entrada,
          salida: alta.salida,
          titular: alta.datos.titular,
          telefono: alta.datos.telefono,
          email: alta.datos.email,
          documento_tipo: alta.datos.documentoTipo,
          documento_numero: alta.datos.documentoNumero,
          adultos: alta.datos.adultos,
          menores: alta.datos.menores,
          importe_pactado: alta.datos.importePactado,
          nota: alta.datos.nota,
          armado_id: alta.armadoId,
          cama_id: alta.camaId,
          reserva_id: alta.reservaId ?? null,
          creada_por: alta.creadaPor,
          dado_de_alta_en: alta.dadaDeAltaEn,
        })
        .onConflict((oc) => oc.doNothing())
        .returning(COLUMNAS)
        .executeTakeFirst();
      return fila === undefined ? undefined : aEstadia(fila);
    },
    async ocupar(empresa, o) {
      await db
        .insertInto("ocupacion_de_agenda")
        .values({
          empresa_id: empresa,
          sucursal_id: o.sucursalId,
          recurso_id: o.habitacionId,
          noches: sql<string>`daterange(${o.desde}::date, ${o.hasta}::date, '[)')`,
          estadia_id: o.estadiaId,
          bloqueo_id: null,
          bajo_bloqueo_id: o.bajoBloqueoId ?? null,
          creada_en: o.creadaEn,
        })
        .execute();
    },
    async delaReserva(empresa, reservaId) {
      if (!ES_UUID.test(reservaId)) return [];
      const filas = await base(empresa).where("reserva_id", "=", reservaId).orderBy("id").execute();
      return filas.map(aEstadia);
    },
    async porId(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const fila = await base(empresa).where("id", "=", id).executeTakeFirst();
      return fila === undefined ? null : aEstadia(fila);
    },
    async bloquear(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const fila = await base(empresa).where("id", "=", id).forUpdate().executeTakeFirst();
      return fila === undefined ? null : aEstadia(fila);
    },
    async ocupacionesVigentes(empresa, estadiaId) {
      const filas = await db
        .selectFrom("ocupacion_de_agenda")
        .select([
          "recurso_id",
          sql<string>`lower(noches)::text`.as("desde"),
          sql<string>`upper(noches)::text`.as("hasta"),
          "bajo_bloqueo_id",
        ])
        .where("empresa_id", "=", empresa)
        .where("estadia_id", "=", estadiaId)
        .where("vigente", "=", true)
        .orderBy(sql`lower(noches)`)
        .execute();
      return filas.map((f) => ({
        habitacionId: f.recurso_id,
        desde: f.desde,
        hasta: f.hasta,
        bajoBloqueoId: f.bajo_bloqueo_id,
      }));
    },
    async abiertasConNochesEn(empresa, habitacionId, desde, hasta) {
      const filas = await db
        .selectFrom("ocupacion_de_agenda as o")
        .innerJoin("estadia as e", (join) =>
          join.onRef("e.id", "=", "o.estadia_id").onRef("e.empresa_id", "=", "o.empresa_id"),
        )
        .select("e.id as id")
        .distinct()
        .where("o.empresa_id", "=", empresa)
        .where("o.recurso_id", "=", habitacionId)
        .where("o.vigente", "=", true)
        .where("e.estado", "in", ["CONFIRMADA", "EN_CASA"])
        .where(sql<boolean>`o.noches && daterange(${desde}::date, ${hasta}::date, '[)')`)
        .orderBy("e.id")
        .execute();
      return filas.map((f) => f.id);
    },
    async marcadasPorElBloqueo(empresa, bloqueoId) {
      const filas = await db
        .selectFrom("ocupacion_de_agenda")
        .select("estadia_id")
        .distinct()
        .where("empresa_id", "=", empresa)
        .where("bajo_bloqueo_id", "=", bloqueoId)
        .where("vigente", "=", true)
        .orderBy("estadia_id")
        .execute();
      return filas.flatMap((f) => (f.estadia_id === null ? [] : [f.estadia_id]));
    },
    async paraResolver(empresa, sucursales, hoy): Promise<readonly EstadiaParaResolver[]> {
      if (sucursales !== null && sucursales.length === 0) return [];
      let consulta = db
        .selectFrom("ocupacion_de_agenda as o")
        .innerJoin("estadia as e", (join) =>
          join.onRef("e.id", "=", "o.estadia_id").onRef("e.empresa_id", "=", "o.empresa_id"),
        )
        .innerJoin("recurso as r", (join) =>
          join.onRef("r.id", "=", "o.recurso_id").onRef("r.empresa_id", "=", "o.empresa_id"),
        )
        .select([
          "e.id as estadia_id",
          "e.reserva_id as reserva_id",
          "e.titular as titular",
          "r.nombre as habitacion",
          sql<string>`min(lower(o.noches))::text`.as("desde"),
          sql<string>`max(upper(o.noches))::text`.as("hasta"),
        ])
        .where("o.empresa_id", "=", empresa)
        .where("o.vigente", "=", true)
        .where("o.bajo_bloqueo_id", "is not", null)
        .where("e.estado", "in", ["CONFIRMADA", "EN_CASA"])
        .where(sql<boolean>`upper(o.noches) > ${hoy}::date`);
      if (sucursales !== null) consulta = consulta.where("e.sucursal_id", "in", sucursales);
      const filas = await consulta
        .groupBy(["e.id", "e.reserva_id", "e.titular", "r.id", "r.nombre"])
        .orderBy(sql`min(lower(o.noches))`)
        .orderBy(sql`lower(r.nombre)`)
        .orderBy("e.id")
        .execute();
      return filas.map((f) => ({
        estadiaId: f.estadia_id,
        reservaId: f.reserva_id,
        titular: f.titular,
        habitacion: f.habitacion,
        desde: f.desde,
        hasta: f.hasta,
      }));
    },
    async liberarOcupaciones(empresa, estadiaId, motivo, en) {
      const filas = await db
        .updateTable("ocupacion_de_agenda")
        .set({ vigente: false, liberada_en: en, motivo_de_liberacion: motivo })
        .where("empresa_id", "=", empresa)
        .where("estadia_id", "=", estadiaId)
        .where("vigente", "=", true)
        .returning("id")
        .execute();
      return filas.length;
    },
    async corregirDatos(empresa, id, versionEsperada, d) {
      const fila = await db
        .updateTable("estadia")
        .set({
          titular: d.titular,
          telefono: d.telefono,
          email: d.email,
          documento_tipo: d.documentoTipo,
          documento_numero: d.documentoNumero,
          adultos: d.adultos,
          menores: d.menores,
          importe_pactado: d.importePactado,
          nota: d.nota,
        })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("version", "=", versionEsperada)
        .where("estado", "in", ["CONFIRMADA", "EN_CASA"])
        .returning(COLUMNAS)
        .executeTakeFirst();
      return fila === undefined ? null : aEstadia(fila);
    },
    async reprogramar(empresa, id, versionEsperada, c) {
      const fila = await db
        .updateTable("estadia")
        .set({ recurso_id: c.habitacionId, entrada: c.entrada, salida: c.salida })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("version", "=", versionEsperada)
        .where("estado", "in", ["CONFIRMADA", "EN_CASA"])
        .returning(COLUMNAS)
        .executeTakeFirst();
      return fila === undefined ? null : aEstadia(fila);
    },
    async cambiarArmadoYCama(empresa, id, versionEsperada, c) {
      const fila = await db
        .updateTable("estadia")
        .set({ armado_id: c.armadoId, cama_id: c.camaId })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("version", "=", versionEsperada)
        .where("estado", "in", ["CONFIRMADA", "EN_CASA"])
        .returning(COLUMNAS)
        .executeTakeFirst();
      return fila === undefined ? null : aEstadia(fila);
    },
    registrarEntrada: (empresa, id, h) =>
      transicion(empresa, id, "CONFIRMADA", {
        estado: "EN_CASA",
        entrada_registrada_por: h.por,
        entrada_registrada_en: h.en,
      }),
    registrarSalida: (empresa, id, h) =>
      transicion(empresa, id, "EN_CASA", {
        estado: "FINALIZADA",
        salida: h.salida,
        salida_registrada_por: h.por,
        salida_registrada_en: h.en,
      }),
    async canceladaEn(empresa, id) {
      const f = await db
        .selectFrom("estadia")
        .select("cancelada_en")
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      return f?.cancelada_en ?? null;
    },
    cancelar: (empresa, id, h) =>
      transicion(empresa, id, "CONFIRMADA", {
        estado: "CANCELADA",
        cancelada_por: h.por,
        cancelada_en: h.en,
        motivo_de_cancelacion: h.motivo,
      }),
    marcarNoShow: (empresa, id, h) =>
      transicion(empresa, id, "CONFIRMADA", {
        estado: "NO_SHOW",
        no_show_por: h.por,
        no_show_en: h.en,
      }),
    async deLaListaPorId(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const f = await deLaLista(empresa).where("e.id", "=", id).executeTakeFirst();
      return f === undefined
        ? null
        : { ...aEstadia(f), habitacion: f.habitacion, noches: f.noches };
    },
    async listar(empresa, sucursales, filtro) {
      if (sucursales !== null && sucursales.length === 0) return [];
      if (filtro.estados !== undefined && filtro.estados.length === 0) return [];
      let consulta = deLaLista(empresa);
      if (sucursales !== null) consulta = consulta.where("e.sucursal_id", "in", sucursales);
      if (filtro.estados !== undefined) consulta = consulta.where("e.estado", "in", filtro.estados);
      // Tienen alguna noche en [desde, hasta): empiezan antes del final y terminan después del comienzo.
      if (filtro.hasta !== undefined) {
        consulta = consulta.where("e.entrada", "<", sql<string>`${filtro.hasta}::date`);
      }
      if (filtro.desde !== undefined) {
        consulta = consulta.where("e.salida", ">", sql<string>`${filtro.desde}::date`);
      }
      const filas = await consulta
        .orderBy("e.entrada")
        .orderBy(sql`lower(r.nombre)`)
        .orderBy("e.id")
        .execute();
      return filas.map((f) => ({ ...aEstadia(f), habitacion: f.habitacion, noches: f.noches }));
    },
  };
}
