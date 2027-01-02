import type { Kysely } from "kysely";
import type { EmpresaId, PersonaId } from "../../../primitivas/identificadores/marca";
import type { GrupoDeSucursales } from "../dominio/grupo-de-sucursales";
import { FORMA_DE_UUID, type EmpresasDb } from "./repositorios";

export interface RepositorioDeGrupos {
  /** El grupo con sus sucursales, activo o no; `null` si no existe o es de otra empresa. */
  obtener(empresa: EmpresaId, id: string): Promise<GrupoDeSucursales | null>;
  /** Toma la fila del grupo (`FOR UPDATE`) y lo lee: todo cambio empieza por acá. */
  bloquear(empresa: EmpresaId, id: string): Promise<GrupoDeSucursales | null>;
  /** Los grupos activos de la empresa, ordenados por nombre e id. */
  listarActivos(empresa: EmpresaId): Promise<GrupoDeSucursales[]>;
  /** Da de alta el grupo con sus sucursales; `false` si el id ya estaba usado. */
  crear(
    empresa: EmpresaId,
    datos: Readonly<{
      id: string;
      nombre: string;
      creadoPor: PersonaId;
      sucursalIds: readonly string[];
    }>,
  ): Promise<boolean>;
  /** Escribe el grupo (una versión nueva) si la versión coincide; `false` si no. */
  guardar(
    empresa: EmpresaId,
    id: string,
    versionEsperada: number,
    cambios: Readonly<{ nombre: string; activo: boolean }>,
  ): Promise<boolean>;
  /** Deja como sucursales del grupo exactamente estas; las que salen quedan inactivas (no se borra). */
  fijarSucursales(empresa: EmpresaId, id: string, sucursalIds: readonly string[]): Promise<void>;
}

export function crearRepositorioDeGrupos(db: Kysely<EmpresasDb>): RepositorioDeGrupos {
  async function leer(empresa: EmpresaId, id: string | null): Promise<GrupoDeSucursales[]> {
    let consulta = db
      .selectFrom("grupo_de_sucursales")
      .select(["id", "nombre", "activo", "version"])
      .where("empresa_id", "=", empresa)
      .orderBy("nombre")
      .orderBy("id");
    consulta = id === null ? consulta.where("activo", "=", true) : consulta.where("id", "=", id);
    const grupos = await consulta.execute();
    if (grupos.length === 0) return [];
    const miembros = await db
      .selectFrom("grupo_de_sucursales_miembro")
      .select(["grupo_id", "sucursal_id"])
      .where("empresa_id", "=", empresa)
      .where("activo", "=", true)
      .where(
        "grupo_id",
        "in",
        grupos.map((g) => g.id),
      )
      .orderBy("sucursal_id")
      .execute();
    return grupos.map((g) => ({
      ...g,
      sucursalIds: miembros.filter((m) => m.grupo_id === g.id).map((m) => m.sucursal_id),
    }));
  }

  async function fijarSucursales(
    empresa: EmpresaId,
    id: string,
    sucursalIds: readonly string[],
  ): Promise<void> {
    await db
      .updateTable("grupo_de_sucursales_miembro")
      .set({ activo: false })
      .where("empresa_id", "=", empresa)
      .where("grupo_id", "=", id)
      .where("activo", "=", true)
      .where("sucursal_id", "not in", [...sucursalIds])
      .execute();
    // Las que ya estaban (aunque hubieran salido) se reactivan; las nuevas se insertan.
    await db
      .updateTable("grupo_de_sucursales_miembro")
      .set({ activo: true })
      .where("empresa_id", "=", empresa)
      .where("grupo_id", "=", id)
      .where("activo", "=", false)
      .where("sucursal_id", "in", [...sucursalIds])
      .execute();
    await db
      .insertInto("grupo_de_sucursales_miembro")
      .values(sucursalIds.map((s) => ({ grupo_id: id, empresa_id: empresa, sucursal_id: s })))
      .onConflict((c) => c.columns(["empresa_id", "grupo_id", "sucursal_id"]).doNothing())
      .execute();
  }

  return {
    async obtener(empresa, id) {
      if (!FORMA_DE_UUID.test(id)) return null;
      return (await leer(empresa, id))[0] ?? null;
    },
    async bloquear(empresa, id) {
      if (!FORMA_DE_UUID.test(id)) return null;
      await db
        .selectFrom("grupo_de_sucursales")
        .select("id")
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .forUpdate()
        .execute();
      return (await leer(empresa, id))[0] ?? null;
    },
    listarActivos: (empresa) => leer(empresa, null),
    async crear(empresa, { id, nombre, creadoPor, sucursalIds }) {
      const alta = await db
        .insertInto("grupo_de_sucursales")
        .values({ id, empresa_id: empresa, nombre, creado_por: creadoPor })
        .onConflict((c) => c.column("id").doNothing())
        .executeTakeFirst();
      if (alta.numInsertedOrUpdatedRows !== 1n) return false;
      await fijarSucursales(empresa, id, sucursalIds);
      return true;
    },
    async guardar(empresa, id, versionEsperada, cambios) {
      const escrito = await db
        .updateTable("grupo_de_sucursales")
        .set(cambios)
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("version", "=", versionEsperada)
        .executeTakeFirst();
      return escrito.numUpdatedRows === 1n;
    },
    fijarSucursales,
  };
}
