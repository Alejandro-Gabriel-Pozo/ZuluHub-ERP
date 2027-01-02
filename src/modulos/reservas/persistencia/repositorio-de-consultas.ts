import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import {
  ESTADOS_DE_CONSULTA,
  type DatosDeConsulta,
  type EstadoDeConsulta,
} from "../dominio/consulta-de-alojamiento";
import type { ReservasDb } from "./esquema";

export { ESTADOS_DE_CONSULTA, type EstadoDeConsulta };

/** Las consultas de alojamiento (0490). Todo filtra por empresa; no se borran. */

export type ConsultaDeAlojamiento = DatosDeConsulta &
  Readonly<{
    id: string;
    sucursalId: string;
    origen: "MOSTRADOR" | "FORMULARIO";
    estado: EstadoDeConsulta;
    motivoDeDescarte: string | null;
    parteId: string | null;
    reservaId: string | null;
    recibidaEn: Date;
    /** Entró con el tope de la empresa superado: se atiende aparte. */
    paraRevisar: boolean;
    version: number;
  }>;

export type NuevaConsulta = DatosDeConsulta &
  Readonly<{ id: string; sucursalId: string; creadaPor: string; recibidaEn: Date }>;

export type Retencion = Readonly<{
  id: string;
  consultaId: string;
  habitacionId: string;
  venceEn: Date;
  vigente: boolean;
}>;

export type NuevaRetencion = Readonly<{
  id: string;
  consultaId: string;
  sucursalId: string;
  habitacionId: string;
  desde: string;
  hasta: string;
  venceEn: Date;
  creadaEn: Date;
}>;

export type FiltroDeConsultas = Readonly<{
  sucursales: readonly string[] | null;
  estados: readonly EstadoDeConsulta[];
  tope: number;
}>;

export interface RepositorioDeConsultas {
  porId(empresa: EmpresaId, id: string): Promise<ConsultaDeAlojamiento | null>;
  /** Como `porId`, tomada `FOR UPDATE`: dos cambios a la vez van de a uno. */
  bloquear(empresa: EmpresaId, id: string): Promise<ConsultaDeAlojamiento | null>;
  /** `false` si ya hay una con ese id (no escribe). */
  insertar(empresa: EmpresaId, alta: NuevaConsulta): Promise<boolean>;
  listar(empresa: EmpresaId, filtro: FiltroDeConsultas): Promise<readonly ConsultaDeAlojamiento[]>;
  cambiarEstado(
    empresa: EmpresaId,
    id: string,
    cambio: Readonly<{ estado: EstadoDeConsulta; motivoDeDescarte: string | null }>,
  ): Promise<void>;
  /** La base no deja cambiar el cliente una vez puesto. */
  vincularParte(empresa: EmpresaId, id: string, parteId: string): Promise<void>;
  marcarReservada(empresa: EmpresaId, id: string, reservaId: string): Promise<void>;
  retencionPorId(empresa: EmpresaId, id: string): Promise<Retencion | null>;
  /** `false` si ya hay una con ese id. Sobre noches ocupadas rechaza la base (exclusión). */
  retener(empresa: EmpresaId, alta: NuevaRetencion): Promise<boolean>;
  /** ¿Alguna retención todavía vigente a `ahora` pisa esas noches de la habitación? */
  hayRetencionViva(
    empresa: EmpresaId,
    habitacionId: string,
    desde: string,
    hasta: string,
    ahora: Date,
  ): Promise<boolean>;
  /** Libera todo lo que la consulta retiene (lo vencido, como `VENCIDA`) y dice cuántas eran. */
  liberarRetenciones(empresa: EmpresaId, consultaId: string, ahora: Date): Promise<number>;
  /**
   * Vacía los datos personales de las consultas de un cliente que se anonimiza. Las abiertas quedan descartadas (después
   * ya no podrían cambiar) y nada queda retenido. Repetible: lo ya vaciado no se toca.
   */
  anonimizarDeLaParte(empresa: EmpresaId, parteId: string, ahora: Date): Promise<void>;
}

const COLUMNAS = [
  "id",
  "sucursal_id",
  "origen",
  "nombre",
  "telefono",
  "email",
  sql<string>`entrada::text`.as("entrada"),
  sql<string>`salida::text`.as("salida"),
  "adultos",
  "menores",
  "mensaje",
  "estado",
  "motivo_de_descarte",
  "parte_id",
  "reserva_id",
  "recibida_en",
  "para_revisar",
  "version",
] as const;

type Fila = Readonly<{
  id: string;
  sucursal_id: string;
  origen: string;
  nombre: string;
  telefono: string | null;
  email: string | null;
  entrada: string;
  salida: string;
  adultos: number;
  menores: number;
  mensaje: string | null;
  estado: string;
  motivo_de_descarte: string | null;
  parte_id: string | null;
  reserva_id: string | null;
  recibida_en: Date;
  para_revisar: boolean;
  version: number;
}>;

function deFila(f: Fila): ConsultaDeAlojamiento {
  return {
    id: f.id,
    sucursalId: f.sucursal_id,
    origen: f.origen as "MOSTRADOR" | "FORMULARIO",
    nombre: f.nombre,
    telefono: f.telefono,
    email: f.email,
    entrada: f.entrada as FechaCivil,
    salida: f.salida as FechaCivil,
    adultos: f.adultos,
    menores: f.menores,
    mensaje: f.mensaje,
    estado: f.estado as EstadoDeConsulta,
    motivoDeDescarte: f.motivo_de_descarte,
    parteId: f.parte_id,
    reservaId: f.reserva_id,
    recibidaEn: f.recibida_en,
    paraRevisar: f.para_revisar,
    version: f.version,
  };
}

export function crearRepositorioDeConsultas(db: Kysely<ReservasDb>): RepositorioDeConsultas {
  const una = (empresa: EmpresaId, id: string) =>
    db
      .selectFrom("consulta")
      .select(COLUMNAS)
      .where("empresa_id", "=", empresa)
      .where("id", "=", id);
  const repositorio: RepositorioDeConsultas = {
    async porId(empresa, id) {
      const fila = await una(empresa, id).executeTakeFirst();
      return fila === undefined ? null : deFila(fila);
    },
    async bloquear(empresa, id) {
      const fila = await una(empresa, id).forUpdate().executeTakeFirst();
      return fila === undefined ? null : deFila(fila);
    },
    async insertar(empresa, alta) {
      const resultado = await db
        .insertInto("consulta")
        .values({
          id: alta.id,
          empresa_id: empresa,
          sucursal_id: alta.sucursalId,
          origen: "MOSTRADOR",
          nombre: alta.nombre,
          telefono: alta.telefono,
          email: alta.email,
          entrada: alta.entrada,
          salida: alta.salida,
          adultos: alta.adultos,
          menores: alta.menores,
          mensaje: alta.mensaje,
          creada_por: alta.creadaPor,
          recibida_en: alta.recibidaEn,
        })
        .onConflict((oc) => oc.column("id").doNothing())
        .executeTakeFirst();
      return resultado.numInsertedOrUpdatedRows === 1n;
    },
    async listar(empresa, filtro) {
      if (filtro.sucursales !== null && filtro.sucursales.length === 0) return [];
      let consulta = db
        .selectFrom("consulta")
        .select(COLUMNAS)
        .where("empresa_id", "=", empresa)
        .where("estado", "in", [...filtro.estados]);
      if (filtro.sucursales !== null) {
        consulta = consulta.where("sucursal_id", "in", [...filtro.sucursales]);
      }
      const filas = await consulta
        .orderBy("recibida_en", "desc")
        .orderBy("id")
        .limit(filtro.tope)
        .execute();
      return filas.map(deFila);
    },
    async cambiarEstado(empresa, id, cambio) {
      await db
        .updateTable("consulta")
        .set({ estado: cambio.estado, motivo_de_descarte: cambio.motivoDeDescarte })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .execute();
    },
    async vincularParte(empresa, id, parteId) {
      await db
        .updateTable("consulta")
        .set({ parte_id: parteId })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .execute();
    },
    async marcarReservada(empresa, id, reservaId) {
      await db
        .updateTable("consulta")
        .set({ estado: "RESERVADA", reserva_id: reservaId })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .execute();
    },
    async retencionPorId(empresa, id) {
      const f = await db
        .selectFrom("ocupacion_de_agenda")
        .select(["id", "consulta_id", "recurso_id", "vence_en", "vigente"])
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      return f === undefined || f.consulta_id === null || f.vence_en === null
        ? null
        : {
            id: f.id,
            consultaId: f.consulta_id,
            habitacionId: f.recurso_id,
            venceEn: f.vence_en,
            vigente: f.vigente,
          };
    },
    async retener(empresa, alta) {
      const resultado = await db
        .insertInto("ocupacion_de_agenda")
        .values({
          id: alta.id,
          empresa_id: empresa,
          sucursal_id: alta.sucursalId,
          recurso_id: alta.habitacionId,
          noches: sql<string>`daterange(${alta.desde}::date, ${alta.hasta}::date, '[)')`,
          bloqueo_id: null,
          estadia_id: null,
          consulta_id: alta.consultaId,
          vence_en: alta.venceEn,
          creada_en: alta.creadaEn,
        })
        .onConflict((oc) => oc.column("id").doNothing())
        .executeTakeFirst();
      return resultado.numInsertedOrUpdatedRows === 1n;
    },
    async hayRetencionViva(empresa, habitacionId, desde, hasta, ahora) {
      const fila = await db
        .selectFrom("ocupacion_de_agenda")
        .select("id")
        .where("empresa_id", "=", empresa)
        .where("recurso_id", "=", habitacionId)
        .where("vigente", "=", true)
        .where("vence_en", ">", ahora)
        .where(sql<boolean>`noches && daterange(${desde}::date, ${hasta}::date, '[)')`)
        .limit(1)
        .executeTakeFirst();
      return fila !== undefined;
    },
    async liberarRetenciones(empresa, consultaId, ahora) {
      const resultado = await db
        .updateTable("ocupacion_de_agenda")
        .set({
          vigente: false,
          liberada_en: ahora,
          motivo_de_liberacion: sql<string>`case when vence_en <= ${ahora} then 'VENCIDA' else 'RETENCION_LIBERADA' end`,
        })
        .where("empresa_id", "=", empresa)
        .where("consulta_id", "=", consultaId)
        .where("vigente", "=", true)
        .executeTakeFirst();
      return Number(resultado.numUpdatedRows);
    },
    async anonimizarDeLaParte(empresa, parteId, ahora) {
      // Primero se toman: nadie puede retener desde una de ellas mientras se vacían.
      const suyas = await db
        .selectFrom("consulta")
        .select("id")
        .where("empresa_id", "=", empresa)
        .where("parte_id", "=", parteId)
        .where("anonimizada_en", "is", null)
        .orderBy("id")
        .forUpdate()
        .execute();
      for (const { id } of suyas) {
        await repositorio.liberarRetenciones(empresa, id, ahora);
        await db
          .updateTable("consulta")
          .set({
            estado: sql<string>`case when estado in ('NUEVA', 'EN_SEGUIMIENTO') then 'DESCARTADA' else estado end`,
            nombre: "Anonimizada",
            telefono: null,
            email: null,
            mensaje: null,
            motivo_de_descarte: null,
            anonimizada_en: ahora,
          })
          .where("empresa_id", "=", empresa)
          .where("id", "=", id)
          .execute();
      }
    },
  };
  return repositorio;
}
