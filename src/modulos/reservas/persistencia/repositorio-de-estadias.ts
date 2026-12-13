import { sql, type Kysely, type UpdateObject } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import {
  ESTADIA_ANONIMIZADA_TEXTO,
  esEstadoDeEstadia,
  type EstadoDeEstadia,
} from "../dominio/estadias";
import { hayAlgunaSenal, senalesDelHuesped } from "../dominio/huesped-recurrente";
import type { ReservasDb } from "./esquema";
import type { Estadia, RepositorioDeEstadias } from "./tipos-de-estadias";

export type {
  AltaDeEstadia,
  AltaDeOcupacionDeEstadia,
  DatosDeLaEstadia,
  Estadia,
  EstadiaDeLaLista,
  FiltroDeEstadias,
  MotivoDeLiberacionDeEstadia,
  OcupacionDeEstadia,
  RepositorioDeEstadias,
  ResultadoDeVincularEstadia,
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
    async vincularConCliente(empresa, id, parteId) {
      if (!ES_UUID.test(id)) return "NO_EXISTE";
      const actual = await db
        .selectFrom("estadia")
        .select("parte_id")
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .forUpdate()
        .executeTakeFirst();
      if (actual === undefined) return "NO_EXISTE";
      if (actual.parte_id === parteId) return "YA_ESTABA";
      if (actual.parte_id !== null) return "OTRA_PARTE";
      const filas = await db
        .updateTable("estadia")
        .set({ parte_id: parteId })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("parte_id", "is", null)
        .returning("id")
        .execute();
      // La fila está bloqueada por esta transacción: que no cambie es una base inconsistente, no una carrera.
      if (filas.length !== 1) throw new Error("reservas: la estadía bloqueada no se pudo vincular");
      return "VINCULADA";
    },
    async anonimizarDeLaParte(empresa, parteId, ahora) {
      const filas = await db
        .updateTable("estadia")
        .set({
          titular: ESTADIA_ANONIMIZADA_TEXTO,
          telefono: null,
          email: null,
          documento_tipo: null,
          documento_numero: null,
          nota: null,
          anonimizada_en: ahora,
        })
        .where("empresa_id", "=", empresa)
        .where("parte_id", "=", parteId)
        .where("anonimizada_en", "is", null)
        .returning("id")
        .execute();
      return filas.length;
    },
    async ocupacionesVigentes(empresa, estadiaId) {
      const filas = await db
        .selectFrom("ocupacion_de_agenda")
        .select([
          "recurso_id",
          sql<string>`lower(noches)::text`.as("desde"),
          sql<string>`upper(noches)::text`.as("hasta"),
        ])
        .where("empresa_id", "=", empresa)
        .where("estadia_id", "=", estadiaId)
        .where("vigente", "=", true)
        .orderBy(sql`lower(noches)`)
        .execute();
      return filas.map((f) => ({ habitacionId: f.recurso_id, desde: f.desde, hasta: f.hasta }));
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
    async huespedYaSeAlojo(empresa, datos, excluirEstadiaId) {
      const senales = senalesDelHuesped(datos);
      if (!hayAlgunaSenal(senales)) return false;
      if (excluirEstadiaId !== undefined && !ES_UUID.test(excluirEstadiaId)) return false;
      // Cada condición usa su índice parcial de la migración 0177; el teléfono, EXACTAMENTE la expresión indexada.
      let busqueda = db
        .selectFrom("estadia")
        .select(sql<number>`1`.as("uno"))
        .where("empresa_id", "=", empresa)
        .where("estado", "in", ["EN_CASA", "FINALIZADA"])
        .where((eb) =>
          eb.or([
            ...(senales.documento === null
              ? []
              : [
                  eb.and([
                    eb("documento_tipo", "=", senales.documento.tipo),
                    eb("documento_numero", "=", senales.documento.numero),
                  ]),
                ]),
            ...(senales.telefono === null
              ? []
              : [
                  eb.and([
                    eb("telefono", "is not", null),
                    eb(
                      sql<string>`right(regexp_replace(telefono, '\\D', '', 'g'), 10)`,
                      "=",
                      senales.telefono,
                    ),
                  ]),
                ]),
            ...(senales.email === null ? [] : [eb("email", "=", senales.email)]),
          ]),
        );
      if (excluirEstadiaId !== undefined) busqueda = busqueda.where("id", "<>", excluirEstadiaId);
      return (await busqueda.limit(1).executeTakeFirst()) !== undefined;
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
