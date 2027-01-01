import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ReservasDb } from "./esquema";

export type Habitacion = Readonly<{
  id: string;
  sucursalId: string;
  nombre: string;
  /** `HH:MM`. */
  horaEntrada: string;
  horaSalida: string;
  activoDesde: string;
  /** El primer día que ya no se ofrece (`null`: sin baja). */
  inactivoDesde: string | null;
  version: number;
}>;

export type TipoDeLaHabitacion = Readonly<{
  id: string;
  habitacionId: string;
  tipoId: string;
  vigenteDesde: string;
}>;

export type AltaDeHabitacion = Readonly<{
  id: string;
  sucursalId: string;
  nombre: string;
  horaEntrada: string;
  horaSalida: string;
  activoDesde: string;
  creadoPor: string;
  dadoDeAltaEn: Date;
}>;

export type AsignacionDeTipo = Readonly<{
  /** `undefined`: lo fija la base (la primera asignación, que entra con el alta de la habitación y se reconoce por ella). */
  id: string | undefined;
  sucursalId: string;
  habitacionId: string;
  tipoId: string;
  vigenteDesde: string;
  asignadaEn: Date;
  asignadaPor: string;
}>;

/**
 * Las habitaciones de la empresa (una sucursal cada una) y su tipo con vigencia. El alta es `INSERT ... ON CONFLICT DO NOTHING` sobre las únicas (el id que manda la pantalla y el
 * nombre por sucursal). El tipo de cada habitación es solo inserción: un cambio es una fila nueva con su día. La baja es el día desde el que no se ofrece (no se borra nada).
 */
export interface RepositorioDeHabitaciones {
  /** `undefined` si ya había una habitación con ese id o con ese nombre en la sucursal. */
  insertar(empresa: EmpresaId, alta: AltaDeHabitacion): Promise<Habitacion | undefined>;
  /** `undefined` si ya había una asignación con ese id o con ese día para la habitación. */
  asignarTipo(
    empresa: EmpresaId,
    asignacion: AsignacionDeTipo,
  ): Promise<TipoDeLaHabitacion | undefined>;
  porId(empresa: EmpresaId, id: string): Promise<Habitacion | null>;
  /** La habitación tomada `FOR UPDATE`: dos cambios a la vez sobre ella se serializan. */
  bloquear(empresa: EmpresaId, id: string): Promise<Habitacion | null>;
  asignacionPorId(empresa: EmpresaId, id: string): Promise<TipoDeLaHabitacion | null>;
  /** Todas las asignaciones de tipo de la habitación, por día. */
  tipos(empresa: EmpresaId, habitacionId: string): Promise<readonly TipoDeLaHabitacion[]>;
  /** `null` si la versión ya no es la esperada. */
  cambiar(
    empresa: EmpresaId,
    id: string,
    versionEsperada: number,
    cambio: Readonly<{ nombre: string; horaEntrada: string; horaSalida: string }>,
  ): Promise<Habitacion | null>;
  cambiarBaja(
    empresa: EmpresaId,
    id: string,
    versionEsperada: number,
    inactivoDesde: string | null,
  ): Promise<Habitacion | null>;
  /** Las habitaciones de las sucursales dadas (`null` = todas), por sucursal y nombre; las dadas de baja a `hoy` solo si se piden. */
  listar(
    empresa: EmpresaId,
    sucursales: readonly string[] | null,
    incluirDadasDeBaja: boolean,
    hoy: string,
  ): Promise<readonly Habitacion[]>;
  /** Las asignaciones de varias habitaciones a la vez (para la lista). */
  tiposDe(
    empresa: EmpresaId,
    habitaciones: readonly string[],
  ): Promise<readonly TipoDeLaHabitacion[]>;
}

const COLUMNAS = [
  "id",
  "sucursal_id",
  "nombre",
  sql<string>`to_char(hora_entrada, 'HH24:MI')`.as("hora_entrada"),
  sql<string>`to_char(hora_salida, 'HH24:MI')`.as("hora_salida"),
  sql<string>`activo_desde::text`.as("activo_desde"),
  sql<string | null>`inactivo_desde::text`.as("inactivo_desde"),
  "version",
] as const;

type Fila = {
  id: string;
  sucursal_id: string;
  nombre: string;
  hora_entrada: string;
  hora_salida: string;
  activo_desde: string;
  inactivo_desde: string | null;
  version: number;
};

const aHabitacion = (f: Fila): Habitacion => ({
  id: f.id,
  sucursalId: f.sucursal_id,
  nombre: f.nombre,
  horaEntrada: f.hora_entrada,
  horaSalida: f.hora_salida,
  activoDesde: f.activo_desde,
  inactivoDesde: f.inactivo_desde,
  version: f.version,
});

const COLUMNAS_DE_ASIGNACION = [
  "id",
  "recurso_id",
  "categoria_id",
  sql<string>`vigente_desde::text`.as("vigente_desde"),
] as const;

type FilaDeAsignacion = {
  id: string;
  recurso_id: string;
  categoria_id: string;
  vigente_desde: string;
};

const aAsignacion = (f: FilaDeAsignacion): TipoDeLaHabitacion => ({
  id: f.id,
  habitacionId: f.recurso_id,
  tipoId: f.categoria_id,
  vigenteDesde: f.vigente_desde,
});

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function crearRepositorioDeHabitaciones(db: Kysely<ReservasDb>): RepositorioDeHabitaciones {
  // Solo habitaciones: un profesional o una mesa son `recurso` por franja (0420) y no lo son.
  const base = (empresa: EmpresaId) =>
    db
      .selectFrom("recurso")
      .select(COLUMNAS)
      .where("empresa_id", "=", empresa)
      .where("modelo", "=", "NOCHE");
  const asignaciones = (empresa: EmpresaId) =>
    db
      .selectFrom("categoria_del_recurso")
      .select(COLUMNAS_DE_ASIGNACION)
      .where("empresa_id", "=", empresa);
  async function actualizar(
    empresa: EmpresaId,
    id: string,
    versionEsperada: number,
    cambio:
      | Readonly<{ nombre: string; hora_entrada: string; hora_salida: string }>
      | Readonly<{ inactivo_desde: string | null }>,
  ) {
    const fila = await db
      .updateTable("recurso")
      .set(cambio)
      .where("empresa_id", "=", empresa)
      .where("modelo", "=", "NOCHE")
      .where("id", "=", id)
      .where("version", "=", versionEsperada)
      .returning(COLUMNAS)
      .executeTakeFirst();
    return fila === undefined ? null : aHabitacion(fila);
  }
  return {
    async insertar(empresa, alta) {
      const fila = await db
        .insertInto("recurso")
        .values({
          id: alta.id,
          empresa_id: empresa,
          sucursal_id: alta.sucursalId,
          nombre: alta.nombre,
          hora_entrada: alta.horaEntrada,
          hora_salida: alta.horaSalida,
          activo_desde: alta.activoDesde,
          creado_por: alta.creadoPor,
          dado_de_alta_en: alta.dadoDeAltaEn,
        })
        .onConflict((oc) => oc.doNothing())
        .returning(COLUMNAS)
        .executeTakeFirst();
      return fila === undefined ? undefined : aHabitacion(fila);
    },
    async asignarTipo(empresa, a) {
      const fila = await db
        .insertInto("categoria_del_recurso")
        .values({
          ...(a.id === undefined ? {} : { id: a.id }),
          empresa_id: empresa,
          sucursal_id: a.sucursalId,
          recurso_id: a.habitacionId,
          categoria_id: a.tipoId,
          vigente_desde: a.vigenteDesde,
          asignada_en: a.asignadaEn,
          asignada_por: a.asignadaPor,
        })
        .onConflict((oc) => oc.doNothing())
        .returning(COLUMNAS_DE_ASIGNACION)
        .executeTakeFirst();
      return fila === undefined ? undefined : aAsignacion(fila);
    },
    async porId(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const fila = await base(empresa).where("id", "=", id).executeTakeFirst();
      return fila === undefined ? null : aHabitacion(fila);
    },
    async bloquear(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const fila = await base(empresa).where("id", "=", id).forUpdate().executeTakeFirst();
      return fila === undefined ? null : aHabitacion(fila);
    },
    async asignacionPorId(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const fila = await asignaciones(empresa).where("id", "=", id).executeTakeFirst();
      return fila === undefined ? null : aAsignacion(fila);
    },
    async tipos(empresa, habitacionId) {
      if (!ES_UUID.test(habitacionId)) return [];
      return (
        await asignaciones(empresa)
          .where("recurso_id", "=", habitacionId)
          .orderBy("vigente_desde")
          .execute()
      ).map(aAsignacion);
    },
    cambiar: (empresa, id, versionEsperada, cambio) =>
      actualizar(empresa, id, versionEsperada, {
        nombre: cambio.nombre,
        hora_entrada: cambio.horaEntrada,
        hora_salida: cambio.horaSalida,
      }),
    cambiarBaja: (empresa, id, versionEsperada, inactivoDesde) =>
      actualizar(empresa, id, versionEsperada, { inactivo_desde: inactivoDesde }),
    async listar(empresa, sucursales, incluirDadasDeBaja, hoy) {
      if (sucursales !== null && sucursales.length === 0) return [];
      let consulta = base(empresa);
      if (sucursales !== null) consulta = consulta.where("sucursal_id", "in", sucursales);
      if (!incluirDadasDeBaja) {
        consulta = consulta.where((eb) =>
          eb.or([
            eb("inactivo_desde", "is", null),
            eb("inactivo_desde", ">", sql<string>`${hoy}::date`),
          ]),
        );
      }
      return (
        await consulta
          .orderBy("sucursal_id")
          .orderBy(sql`lower(nombre)`)
          .orderBy("id")
          .execute()
      ).map(aHabitacion);
    },
    async tiposDe(empresa, habitaciones) {
      if (habitaciones.length === 0) return [];
      return (
        await asignaciones(empresa)
          .where("recurso_id", "in", habitaciones)
          .orderBy("recurso_id")
          .orderBy("vigente_desde")
          .execute()
      ).map(aAsignacion);
    },
  };
}
