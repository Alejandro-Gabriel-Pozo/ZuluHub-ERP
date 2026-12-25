import { sql, type Kysely } from "kysely";
import {
  sucursalId,
  type EmpresaId,
  type SucursalId,
} from "../../../primitivas/identificadores/marca";
import type { ReservasDb } from "./esquema";

export type TipoDeEmpresa = Readonly<{
  id: string;
  nombre: string;
  activo: boolean;
  version: number;
}>;

export type AltaDeTipoDeEmpresa = Readonly<{
  id: string;
  nombre: string;
  dadoDeAltaEn: Date;
  creadoPor: string;
}>;

/**
 * La lista de tipos de habitación de la EMPRESA (0234): solo el nombre; la capacidad sigue en el tipo de la sucursal. El alta es `INSERT ... ON CONFLICT DO NOTHING` (el id que manda la pantalla
 * y el nombre entre los activos). Renombrar y dar de baja escriben con la versión esperada. La base impide dar de baja uno en uso y asignar uno dado de baja (bloqueando esta fila).
 */
export interface RepositorioDeTiposDeEmpresa {
  /** `undefined` si ya había uno con ese id o un activo con ese nombre (no escribe nada). */
  insertar(empresa: EmpresaId, alta: AltaDeTipoDeEmpresa): Promise<TipoDeEmpresa | undefined>;
  porId(empresa: EmpresaId, id: string): Promise<TipoDeEmpresa | null>;
  /** Tomado `FOR UPDATE`: renombrarlo o darlo de baja y asignarlo a la vez se serializan. */
  bloquear(empresa: EmpresaId, id: string): Promise<TipoDeEmpresa | null>;
  /** Tomado `FOR SHARE`: quien lo da de baja a la vez espera. */
  bloquearCompartido(empresa: EmpresaId, id: string): Promise<TipoDeEmpresa | null>;
  /** `null` si la versión ya no es la esperada. */
  cambiar(
    empresa: EmpresaId,
    id: string,
    versionEsperada: number,
    cambio: Readonly<{ nombre: string }> | Readonly<{ activo: false }>,
  ): Promise<TipoDeEmpresa | null>;
  /** Si algún tipo de alguna sucursal (activo o dado de baja) lo usa. */
  enUso(empresa: EmpresaId, id: string): Promise<boolean>;
  /** Las sucursales que tienen algún tipo (activo o dado de baja) que lo usa, sin repetir. */
  sucursalesQueLoUsan(empresa: EmpresaId, id: string): Promise<readonly SucursalId[]>;
  /** Los activos, por nombre. */
  listar(empresa: EmpresaId): Promise<readonly TipoDeEmpresa[]>;
}

const COLUMNAS = ["id", "nombre", "activo", "version"] as const;
const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function crearRepositorioDeTiposDeEmpresa(
  db: Kysely<ReservasDb>,
): RepositorioDeTiposDeEmpresa {
  const base = (empresa: EmpresaId) =>
    db
      .selectFrom("tipo_de_habitacion_de_empresa")
      .select(COLUMNAS)
      .where("empresa_id", "=", empresa);
  return {
    async insertar(empresa, alta) {
      return db
        .insertInto("tipo_de_habitacion_de_empresa")
        .values({
          id: alta.id,
          empresa_id: empresa,
          nombre: alta.nombre,
          dado_de_alta_en: alta.dadoDeAltaEn,
          creado_por: alta.creadoPor,
        })
        .onConflict((oc) => oc.doNothing())
        .returning(COLUMNAS)
        .executeTakeFirst();
    },
    async porId(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      return (await base(empresa).where("id", "=", id).executeTakeFirst()) ?? null;
    },
    async bloquear(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      return (await base(empresa).where("id", "=", id).forUpdate().executeTakeFirst()) ?? null;
    },
    async bloquearCompartido(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      return (await base(empresa).where("id", "=", id).forShare().executeTakeFirst()) ?? null;
    },
    async cambiar(empresa, id, versionEsperada, cambio) {
      const fila = await db
        .updateTable("tipo_de_habitacion_de_empresa")
        .set(cambio)
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("version", "=", versionEsperada)
        .returning(COLUMNAS)
        .executeTakeFirst();
      return fila ?? null;
    },
    async enUso(empresa, id) {
      const fila = await db
        .selectFrom("categoria_de_recurso")
        .select("id")
        .where("empresa_id", "=", empresa)
        .where("tipo_de_empresa_id", "=", id)
        .limit(1)
        .executeTakeFirst();
      return fila !== undefined;
    },
    async sucursalesQueLoUsan(empresa, id) {
      const filas = await db
        .selectFrom("categoria_de_recurso")
        .select("sucursal_id")
        .distinct()
        .where("empresa_id", "=", empresa)
        .where("tipo_de_empresa_id", "=", id)
        .execute();
      return filas.map((f) => sucursalId(f.sucursal_id));
    },
    async listar(empresa) {
      return base(empresa)
        .where("activo", "=", true)
        .orderBy(sql`lower(nombre)`)
        .orderBy("id")
        .execute();
    },
  };
}
