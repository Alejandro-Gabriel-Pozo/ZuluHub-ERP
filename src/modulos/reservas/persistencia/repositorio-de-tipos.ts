import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { Capacidad, EncuadreDeTipo } from "../dominio/habitaciones";
import type { ReservasDb } from "./esquema";

export type TipoDeHabitacion = Readonly<{
  id: string;
  sucursalId: string;
  nombre: string;
  encuadre: EncuadreDeTipo;
  activa: boolean;
  version: number;
}>;

export type CapacidadVigente = Readonly<{
  id: string;
  tipoId: string;
  vigenteDesde: string;
  capacidad: Capacidad;
}>;

export type AltaDeTipo = Readonly<{
  id: string;
  sucursalId: string;
  nombre: string;
  encuadre: EncuadreDeTipo;
  creadaEn: Date;
  creadaPor: string;
}>;

export type AltaDeCapacidad = Readonly<{
  /** `undefined`: lo fija la base (la primera capacidad, que entra con el alta del tipo y se reconoce por él). */
  id: string | undefined;
  tipoId: string;
  vigenteDesde: string;
  capacidad: Capacidad;
  cargadaEn: Date;
  cargadaPor: string;
}>;

/**
 * Los tipos de habitación de la empresa (una sucursal cada uno) y su capacidad con vigencia. El alta es `INSERT ... ON CONFLICT DO NOTHING` sobre las únicas de la tabla (el id que
 * manda la pantalla y el nombre por sucursal): dos altas a la vez dejan UN tipo, y quien pierde no recibe fila. La capacidad es solo inserción: un cambio es una fila nueva con su día.
 * Editar y activar escriben con la versión esperada; la versión y la hora las fija la base.
 */
export interface RepositorioDeTiposDeHabitacion {
  /** `undefined` si ya había un tipo con ese id o con ese nombre en la sucursal (no escribe nada). */
  insertar(empresa: EmpresaId, alta: AltaDeTipo): Promise<TipoDeHabitacion | undefined>;
  /** `undefined` si ya había una capacidad con ese id o con ese día para el tipo. */
  insertarCapacidad(
    empresa: EmpresaId,
    alta: AltaDeCapacidad,
  ): Promise<CapacidadVigente | undefined>;
  porId(empresa: EmpresaId, id: string): Promise<TipoDeHabitacion | null>;
  /** El tipo tomado `FOR UPDATE`: editarlo o desactivarlo y asignarle una habitación a la vez se serializan (la base lo toma `FOR SHARE` al asignar). */
  bloquear(empresa: EmpresaId, id: string): Promise<TipoDeHabitacion | null>;
  /** El tipo tomado `FOR SHARE`: quien lo desactiva a la vez espera. */
  bloquearCompartido(empresa: EmpresaId, id: string): Promise<TipoDeHabitacion | null>;
  capacidadPorId(empresa: EmpresaId, id: string): Promise<CapacidadVigente | null>;
  /** Todas las capacidades del tipo, por día. */
  capacidades(empresa: EmpresaId, tipoId: string): Promise<readonly CapacidadVigente[]>;
  /** `null` si la versión ya no es la esperada. */
  cambiar(
    empresa: EmpresaId,
    id: string,
    versionEsperada: number,
    cambio: Readonly<{ nombre: string; encuadre: EncuadreDeTipo }>,
  ): Promise<TipoDeHabitacion | null>;
  cambiarActiva(
    empresa: EmpresaId,
    id: string,
    versionEsperada: number,
    activa: boolean,
  ): Promise<TipoDeHabitacion | null>;
  /**
   * Si alguna habitación que no está dada de baja a `hoy` (sin baja, o con la baja después de `hoy`) tiene este tipo hoy o lo va a tener (un cambio programado). Es lo que impide
   * desactivar el tipo.
   */
  tieneHabitacionesVigentes(empresa: EmpresaId, tipoId: string, hoy: string): Promise<boolean>;
  /** Los tipos de las sucursales dadas (`null` = todas), por sucursal y nombre; los inactivos solo si se piden. */
  listar(
    empresa: EmpresaId,
    sucursales: readonly string[] | null,
    incluirInactivos: boolean,
  ): Promise<readonly TipoDeHabitacion[]>;
  /** Las capacidades de varios tipos a la vez (para la lista). */
  capacidadesDe(empresa: EmpresaId, tipos: readonly string[]): Promise<readonly CapacidadVigente[]>;
}

const COLUMNAS = ["id", "sucursal_id", "nombre", "encuadre", "activa", "version"] as const;

type Fila = {
  id: string;
  sucursal_id: string;
  nombre: string;
  encuadre: string;
  activa: boolean;
  version: number;
};

/** La base solo admite los dos encuadres (`categoria_encuadre_ck`): otro valor leído es un estado imposible y se trata como error, no se supone. */
function aTipo(f: Fila): TipoDeHabitacion {
  if (f.encuadre !== "HOSPEDAJE" && f.encuadre !== "LOCACION") {
    throw new RangeError(`encuadre desconocido en el tipo ${f.id}`);
  }
  return {
    id: f.id,
    sucursalId: f.sucursal_id,
    nombre: f.nombre,
    encuadre: f.encuadre,
    activa: f.activa,
    version: f.version,
  };
}

const COLUMNAS_DE_CAPACIDAD = [
  "id",
  "categoria_id",
  sql<string>`vigente_desde::text`.as("vigente_desde"),
  "maximo_adultos",
  "maximo_menores",
  "plazas",
  "plazas_en_cama_compartida",
  "maximo_camas_extra",
  "maximo_cunas",
] as const;

type FilaDeCapacidad = {
  id: string;
  categoria_id: string;
  vigente_desde: string;
  maximo_adultos: number;
  maximo_menores: number;
  plazas: number;
  plazas_en_cama_compartida: number;
  maximo_camas_extra: number;
  maximo_cunas: number;
};

const aCapacidad = (f: FilaDeCapacidad): CapacidadVigente => ({
  id: f.id,
  tipoId: f.categoria_id,
  vigenteDesde: f.vigente_desde,
  capacidad: {
    maximoAdultos: f.maximo_adultos,
    maximoMenores: f.maximo_menores,
    plazas: f.plazas,
    plazasEnCamaCompartida: f.plazas_en_cama_compartida,
    maximoCamasExtra: f.maximo_camas_extra,
    maximoCunas: f.maximo_cunas,
  },
});

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function crearRepositorioDeTiposDeHabitacion(
  db: Kysely<ReservasDb>,
): RepositorioDeTiposDeHabitacion {
  const base = (empresa: EmpresaId) =>
    db.selectFrom("categoria_de_recurso").select(COLUMNAS).where("empresa_id", "=", empresa);
  const capacidadesBase = (empresa: EmpresaId) =>
    db
      .selectFrom("capacidad_de_categoria")
      .select(COLUMNAS_DE_CAPACIDAD)
      .where("empresa_id", "=", empresa);
  async function actualizar(
    empresa: EmpresaId,
    id: string,
    versionEsperada: number,
    cambio: Readonly<{ nombre: string; encuadre: EncuadreDeTipo }> | Readonly<{ activa: boolean }>,
  ) {
    const fila = await db
      .updateTable("categoria_de_recurso")
      .set(cambio)
      .where("empresa_id", "=", empresa)
      .where("id", "=", id)
      .where("version", "=", versionEsperada)
      .returning(COLUMNAS)
      .executeTakeFirst();
    return fila === undefined ? null : aTipo(fila);
  }
  return {
    async insertar(empresa, alta) {
      const fila = await db
        .insertInto("categoria_de_recurso")
        .values({
          id: alta.id,
          empresa_id: empresa,
          sucursal_id: alta.sucursalId,
          nombre: alta.nombre,
          encuadre: alta.encuadre,
          creada_en: alta.creadaEn,
          creada_por: alta.creadaPor,
        })
        .onConflict((oc) => oc.doNothing())
        .returning(COLUMNAS)
        .executeTakeFirst();
      return fila === undefined ? undefined : aTipo(fila);
    },
    async insertarCapacidad(empresa, alta) {
      const fila = await db
        .insertInto("capacidad_de_categoria")
        .values({
          ...(alta.id === undefined ? {} : { id: alta.id }),
          empresa_id: empresa,
          categoria_id: alta.tipoId,
          vigente_desde: alta.vigenteDesde,
          maximo_adultos: alta.capacidad.maximoAdultos,
          maximo_menores: alta.capacidad.maximoMenores,
          plazas: alta.capacidad.plazas,
          plazas_en_cama_compartida: alta.capacidad.plazasEnCamaCompartida,
          maximo_camas_extra: alta.capacidad.maximoCamasExtra,
          maximo_cunas: alta.capacidad.maximoCunas,
          cargada_en: alta.cargadaEn,
          cargada_por: alta.cargadaPor,
        })
        .onConflict((oc) => oc.doNothing())
        .returning(COLUMNAS_DE_CAPACIDAD)
        .executeTakeFirst();
      return fila === undefined ? undefined : aCapacidad(fila);
    },
    async porId(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const fila = await base(empresa).where("id", "=", id).executeTakeFirst();
      return fila === undefined ? null : aTipo(fila);
    },
    async bloquear(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const fila = await base(empresa).where("id", "=", id).forUpdate().executeTakeFirst();
      return fila === undefined ? null : aTipo(fila);
    },
    async bloquearCompartido(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const fila = await base(empresa).where("id", "=", id).forShare().executeTakeFirst();
      return fila === undefined ? null : aTipo(fila);
    },
    async capacidadPorId(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const fila = await capacidadesBase(empresa).where("id", "=", id).executeTakeFirst();
      return fila === undefined ? null : aCapacidad(fila);
    },
    async capacidades(empresa, tipoId) {
      if (!ES_UUID.test(tipoId)) return [];
      return (
        await capacidadesBase(empresa)
          .where("categoria_id", "=", tipoId)
          .orderBy("vigente_desde")
          .execute()
      ).map(aCapacidad);
    },
    cambiar: (empresa, id, versionEsperada, cambio) =>
      actualizar(empresa, id, versionEsperada, {
        nombre: cambio.nombre,
        encuadre: cambio.encuadre,
      }),
    cambiarActiva: (empresa, id, versionEsperada, activa) =>
      actualizar(empresa, id, versionEsperada, { activa }),
    async tieneHabitacionesVigentes(empresa, tipoId, hoy) {
      // El tipo de cada habitación hoy (la última asignación que empezó) y los cambios programados; solo de habitaciones sin baja a hoy.
      const fila = await sql<{ hay: boolean }>`
        SELECT EXISTS (
          SELECT 1
            FROM recurso r
           WHERE r.empresa_id = ${empresa}
             AND (r.inactivo_desde IS NULL OR r.inactivo_desde > ${hoy}::date)
             AND (
               EXISTS (SELECT 1 FROM categoria_del_recurso f
                        WHERE f.empresa_id = r.empresa_id AND f.recurso_id = r.id
                          AND f.categoria_id = ${tipoId} AND f.vigente_desde > ${hoy}::date)
               OR ${tipoId}::uuid = (
                 SELECT a.categoria_id FROM categoria_del_recurso a
                  WHERE a.empresa_id = r.empresa_id AND a.recurso_id = r.id AND a.vigente_desde <= ${hoy}::date
                  ORDER BY a.vigente_desde DESC LIMIT 1)
             )
        ) AS hay`.execute(db);
      return fila.rows[0]?.hay === true;
    },
    async listar(empresa, sucursales, incluirInactivos) {
      if (sucursales !== null && sucursales.length === 0) return [];
      let consulta = base(empresa);
      if (sucursales !== null) consulta = consulta.where("sucursal_id", "in", sucursales);
      if (!incluirInactivos) consulta = consulta.where("activa", "=", true);
      return (
        await consulta
          .orderBy("sucursal_id")
          .orderBy(sql`lower(nombre)`)
          .orderBy("id")
          .execute()
      ).map(aTipo);
    },
    async capacidadesDe(empresa, tipos) {
      if (tipos.length === 0) return [];
      return (
        await capacidadesBase(empresa)
          .where("categoria_id", "in", tipos)
          .orderBy("categoria_id")
          .orderBy("vigente_desde")
          .execute()
      ).map(aCapacidad);
    },
  };
}
