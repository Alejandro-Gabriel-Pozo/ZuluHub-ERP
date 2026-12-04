import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ComprasDb } from "./esquema";
import { esUuid } from "./filas";

export type RubroDeGasto = Readonly<{
  id: string;
  nombre: string;
  nombreClave: string;
  /** Texto libre opcional, sin validar contra ningún plan de cuentas (no existe). */
  codigoContable: string | null;
  activo: boolean;
  creadoPor: string;
  creadoEn: Date;
  version: number;
}>;

export type AltaDeRubroDeGasto = Readonly<{
  /** Lo manda quien llama: es la idempotencia del alta (el mismo pedido repetido trae el mismo id). */
  id: string;
  nombre: string;
  nombreClave: string;
  codigoContable: string | null;
  creadoPor: string;
}>;

/**
 * Los rubros de gasto de la empresa (0129; Compras, tramo GS-1): lista plana por empresa, sin IVA asociado, que nace vacía. Un rubro no se borra ni se renombra: se desactiva. El alta es un
 * `INSERT ... ON CONFLICT DO NOTHING` sobre las dos únicas de la tabla (el id y `empresa_id + nombre_clave`): dos altas a la vez del mismo nombre dejan UN rubro, y quien perdió lo sabe porque no
 * recibe fila (la restricción de la base es la que decide, no una lectura previa).
 */
export interface RepositorioDeRubrosDeGasto {
  /** `undefined` si ya había un rubro con ese id o con ese nombre (no escribe nada). */
  insertar(empresa: EmpresaId, alta: AltaDeRubroDeGasto): Promise<RubroDeGasto | undefined>;
  obtener(empresa: EmpresaId, id: string): Promise<RubroDeGasto | null>;
  porNombreClave(empresa: EmpresaId, nombreClave: string): Promise<RubroDeGasto | null>;
  /** El rubro tomado `FOR UPDATE`: desactivarlo y usarlo en un renglón a la vez se serializan. */
  bloquear(empresa: EmpresaId, id: string): Promise<RubroDeGasto | null>;
  /** El rubro tomado `FOR SHARE`: quien lo usa en un renglón a la vez que otra sesión lo desactiva (`FOR UPDATE`) se serializa con ella; varios gastos pueden usarlo a la vez. */
  bloquearCompartido(empresa: EmpresaId, id: string): Promise<RubroDeGasto | null>;
  /** Todos, por nombre; los desactivados solo si se piden. */
  listar(empresa: EmpresaId, incluirDesactivados: boolean): Promise<readonly RubroDeGasto[]>;
  /** `null` si la versión ya no es la esperada. */
  desactivar(empresa: EmpresaId, id: string, versionEsperada: number): Promise<RubroDeGasto | null>;
}

const COLUMNAS = [
  "id",
  "nombre",
  "nombre_clave",
  "codigo_contable",
  "activo",
  "creado_por",
  "creado_en",
  "version",
] as const;

type Fila = {
  id: string;
  nombre: string;
  nombre_clave: string;
  codigo_contable: string | null;
  activo: boolean;
  creado_por: string;
  creado_en: Date;
  version: number;
};

const aRubro = (f: Fila): RubroDeGasto => ({
  id: f.id,
  nombre: f.nombre,
  nombreClave: f.nombre_clave,
  codigoContable: f.codigo_contable,
  activo: f.activo,
  creadoPor: f.creado_por,
  creadoEn: f.creado_en,
  version: f.version,
});

export function crearRepositorioDeRubrosDeGasto(db: Kysely<ComprasDb>): RepositorioDeRubrosDeGasto {
  async function leer(empresa: EmpresaId, id: string, bloquear: "NO" | "EXCLUSIVO" | "COMPARTIDO") {
    if (!esUuid(id)) return null;
    let consulta = db
      .selectFrom("rubro_de_gasto")
      .select(COLUMNAS)
      .where("empresa_id", "=", empresa)
      .where("id", "=", id);
    if (bloquear === "EXCLUSIVO") consulta = consulta.forUpdate();
    if (bloquear === "COMPARTIDO") consulta = consulta.forShare();
    const fila = await consulta.executeTakeFirst();
    return fila === undefined ? null : aRubro(fila);
  }
  return {
    async insertar(empresa, alta) {
      const fila = await db
        .insertInto("rubro_de_gasto")
        .values({
          id: alta.id,
          empresa_id: empresa,
          nombre: alta.nombre,
          nombre_clave: alta.nombreClave,
          codigo_contable: alta.codigoContable,
          creado_por: alta.creadoPor,
        })
        .onConflict((oc) => oc.doNothing())
        .returning(COLUMNAS)
        .executeTakeFirst();
      return fila === undefined ? undefined : aRubro(fila);
    },
    obtener: (empresa, id) => leer(empresa, id, "NO"),
    bloquear: (empresa, id) => leer(empresa, id, "EXCLUSIVO"),
    bloquearCompartido: (empresa, id) => leer(empresa, id, "COMPARTIDO"),
    async porNombreClave(empresa, nombreClave) {
      const fila = await db
        .selectFrom("rubro_de_gasto")
        .select(COLUMNAS)
        .where("empresa_id", "=", empresa)
        .where("nombre_clave", "=", nombreClave)
        .executeTakeFirst();
      return fila === undefined ? null : aRubro(fila);
    },
    async listar(empresa, incluirDesactivados) {
      let consulta = db
        .selectFrom("rubro_de_gasto")
        .select(COLUMNAS)
        .where("empresa_id", "=", empresa);
      if (!incluirDesactivados) consulta = consulta.where("activo", "=", true);
      const filas = await consulta.orderBy("nombre_clave").orderBy("id").execute();
      return filas.map(aRubro);
    },
    async desactivar(empresa, id, versionEsperada) {
      const fila = await db
        .updateTable("rubro_de_gasto")
        .set({ activo: false })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("version", "=", versionEsperada)
        .returning(COLUMNAS)
        .executeTakeFirst();
      return fila === undefined ? null : aRubro(fila);
    },
  };
}
