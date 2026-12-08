import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { VentaSinEmisionDb } from "./esquema";

export type Concepto = Readonly<{
  id: string;
  nombre: string;
  nombreClave: string;
  /** La alícuota con la que se propone el concepto al cargar (una de las ocho de la primitiva `comprobante-fiscal`). */
  alicuotaPorDefecto: string;
  activo: boolean;
  claveDeIdempotencia: string;
  creadoPor: string;
  creadoEn: Date;
  version: number;
}>;

export type AltaDeConcepto = Readonly<{
  nombre: string;
  nombreClave: string;
  alicuotaPorDefecto: string;
  claveDeIdempotencia: string;
  creadoPor: string;
}>;

/**
 * Los conceptos de la empresa (0154; DEC-CVC-005): lista propia por empresa que nace vacía, espejo de los rubros de gasto. Un concepto no se borra ni se renombra: se desactiva. El
 * alta es `INSERT ... ON CONFLICT DO NOTHING` sobre las únicas de la tabla (la clave de idempotencia y `empresa_id + nombre_clave`): dos altas a la vez del mismo nombre dejan UN
 * concepto, y quien pierde no recibe fila (la restricción de la base decide, no una lectura previa).
 */
export interface RepositorioDeConceptos {
  /** `undefined` si ya había un concepto con esa clave o con ese nombre (no escribe nada). */
  insertar(empresa: EmpresaId, alta: AltaDeConcepto): Promise<Concepto | undefined>;
  porClave(empresa: EmpresaId, clave: string): Promise<Concepto | null>;
  porNombreClave(empresa: EmpresaId, nombreClave: string): Promise<Concepto | null>;
  /** El concepto tomado `FOR UPDATE`: desactivarlo y usarlo en un renglón a la vez se serializan. */
  bloquear(empresa: EmpresaId, id: string): Promise<Concepto | null>;
  /**
   * Los conceptos que usa un comprobante, tomados `FOR SHARE`: cargar con el mismo concepto a la vez NO se serializa, pero desactivarlo (`FOR UPDATE`) espera a quien lo está usando.
   * Devuelve solo los que existen en la empresa; el que falta lo detecta quien llama.
   */
  tomarParaUsar(empresa: EmpresaId, ids: readonly string[]): Promise<readonly Concepto[]>;
  /** Todos, por nombre; los desactivados solo si se piden. */
  listar(empresa: EmpresaId, incluirDesactivados: boolean): Promise<readonly Concepto[]>;
  /** `null` si la versión ya no es la esperada. */
  desactivar(empresa: EmpresaId, id: string, versionEsperada: number): Promise<Concepto | null>;
}

const COLUMNAS = [
  "id",
  "nombre",
  "nombre_clave",
  "alicuota_por_defecto",
  "activo",
  "clave_idempotencia",
  "creado_por",
  "creado_en",
  "version",
] as const;

type Fila = {
  id: string;
  nombre: string;
  nombre_clave: string;
  alicuota_por_defecto: string;
  activo: boolean;
  clave_idempotencia: string;
  creado_por: string;
  creado_en: Date;
  version: number;
};

const aConcepto = (f: Fila): Concepto => ({
  id: f.id,
  nombre: f.nombre,
  nombreClave: f.nombre_clave,
  alicuotaPorDefecto: f.alicuota_por_defecto,
  activo: f.activo,
  claveDeIdempotencia: f.clave_idempotencia,
  creadoPor: f.creado_por,
  creadoEn: f.creado_en,
  version: f.version,
});

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function crearRepositorioDeConceptos(db: Kysely<VentaSinEmisionDb>): RepositorioDeConceptos {
  return {
    async insertar(empresa, alta) {
      const fila = await db
        .insertInto("concepto_de_venta_cargada")
        .values({
          empresa_id: empresa,
          nombre: alta.nombre,
          nombre_clave: alta.nombreClave,
          alicuota_por_defecto: alta.alicuotaPorDefecto,
          clave_idempotencia: alta.claveDeIdempotencia,
          creado_por: alta.creadoPor,
        })
        .onConflict((oc) => oc.doNothing())
        .returning(COLUMNAS)
        .executeTakeFirst();
      return fila === undefined ? undefined : aConcepto(fila);
    },
    async porClave(empresa, clave) {
      const fila = await db
        .selectFrom("concepto_de_venta_cargada")
        .select(COLUMNAS)
        .where("empresa_id", "=", empresa)
        .where("clave_idempotencia", "=", clave)
        .executeTakeFirst();
      return fila === undefined ? null : aConcepto(fila);
    },
    async porNombreClave(empresa, nombreClave) {
      const fila = await db
        .selectFrom("concepto_de_venta_cargada")
        .select(COLUMNAS)
        .where("empresa_id", "=", empresa)
        .where("nombre_clave", "=", nombreClave)
        .executeTakeFirst();
      return fila === undefined ? null : aConcepto(fila);
    },
    async bloquear(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const fila = await db
        .selectFrom("concepto_de_venta_cargada")
        .select(COLUMNAS)
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .forUpdate()
        .executeTakeFirst();
      return fila === undefined ? null : aConcepto(fila);
    },
    async tomarParaUsar(empresa, ids) {
      const validos = [...new Set(ids)].filter((id) => ES_UUID.test(id));
      if (validos.length === 0) return [];
      const filas = await db
        .selectFrom("concepto_de_venta_cargada")
        .select(COLUMNAS)
        .where("empresa_id", "=", empresa)
        .where("id", "in", validos)
        .orderBy("id")
        .forShare()
        .execute();
      return filas.map(aConcepto);
    },
    async listar(empresa, incluirDesactivados) {
      let consulta = db
        .selectFrom("concepto_de_venta_cargada")
        .select(COLUMNAS)
        .where("empresa_id", "=", empresa);
      if (!incluirDesactivados) consulta = consulta.where("activo", "=", true);
      const filas = await consulta.orderBy("nombre_clave").orderBy("id").execute();
      return filas.map(aConcepto);
    },
    async desactivar(empresa, id, versionEsperada) {
      const fila = await db
        .updateTable("concepto_de_venta_cargada")
        .set({ activo: false })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("version", "=", versionEsperada)
        .returning(COLUMNAS)
        .executeTakeFirst();
      return fila === undefined ? null : aConcepto(fila);
    },
  };
}
