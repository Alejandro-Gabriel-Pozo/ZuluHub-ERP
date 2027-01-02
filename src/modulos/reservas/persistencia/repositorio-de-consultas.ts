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
  return {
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
  };
}
