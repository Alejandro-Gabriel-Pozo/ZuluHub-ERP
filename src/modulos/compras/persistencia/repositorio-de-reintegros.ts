import { sql, type Kysely } from "kysely";
import type { EmpresaId, PersonaId } from "../../../primitivas/identificadores/marca";
import { MEDIOS_DE_PAGO, type LineaDePago } from "../dominio/pago";
import type { ComprasDb } from "./esquema";
import { esUuid } from "./filas";

export type ReintegroGuardado = Readonly<{
  id: string;
  proveedorId: string;
  /** `YYYY-MM-DD`. */
  fechaDeCobro: string;
  /** Texto decimal de 2 decimales: lo que devolvió el proveedor (la suma de los medios). */
  importe: string;
  /** El motivo del reintegro; `null` en el espejo (que lleva el de la anulación). */
  motivo: string | null;
  claveIdempotencia: string;
  huella: string;
  /** El reintegro que anula esta fila (si es el espejo). */
  anulaA: string | null;
  motivoDeAnulacion: string | null;
  registradoPor: string;
  registradoEn: Date;
}>;

export type AltaDeReintegro = Readonly<{
  proveedorId: string;
  fechaDeCobro: string;
  importe: string;
  medios: readonly LineaDePago[];
  motivo: string;
  clave: string;
  huella: string;
  registradoPor: PersonaId;
}>;

/**
 * El reintegro de un proveedor (0136): cabecera y medios, de solo inserción. `insertar` usa `ON CONFLICT DO NOTHING` y devuelve `undefined` si chocó con la clave de idempotencia (quien llama ya buscó antes); si entra, escribe la
 * cabecera y los medios en la misma transacción (la base exige que sumen al confirmar). Anular es una fila espejo: la única `(empresa, anula_a)` de la base deja una sola.
 */
export interface RepositorioDeReintegros {
  porClave(empresa: EmpresaId, clave: string): Promise<ReintegroGuardado | null>;
  obtener(empresa: EmpresaId, id: string): Promise<ReintegroGuardado | null>;
  insertar(empresa: EmpresaId, alta: AltaDeReintegro): Promise<string | undefined>;
  /** Los medios del reintegro con su importe, en el orden de la lista de medios. */
  mediosDe(empresa: EmpresaId, reintegroId: string): Promise<readonly LineaDePago[]>;
  /** El id del espejo que anuló el reintegro, o `null` si sigue vigente. */
  espejoDe(empresa: EmpresaId, reintegroId: string): Promise<string | null>;
  /** El espejo del reintegro. Una anulación repetida choca con la única `(empresa, anula_a)` y la base lo dice (`reintegro_de_proveedor_anula_uk`). Devuelve el id del espejo. */
  anular(
    empresa: EmpresaId,
    reintegro: ReintegroGuardado,
    espejo: Readonly<{ por: PersonaId; motivo: string; clave: string; huella: string }>,
  ): Promise<string>;
}

type FilaDeReintegro = {
  id: string;
  proveedor_id: string;
  fecha_de_cobro: string;
  importe: string;
  motivo: string | null;
  clave_idempotencia: string;
  huella: string;
  anula_a: string | null;
  motivo_de_anulacion: string | null;
  registrado_por: string;
  registrado_en: Date;
};

export const COLUMNAS_DEL_REINTEGRO = [
  "id",
  "proveedor_id",
  "motivo",
  "clave_idempotencia",
  "huella",
  "anula_a",
  "motivo_de_anulacion",
  "registrado_por",
  "registrado_en",
  sql<string>`fecha_de_cobro::text`.as("fecha_de_cobro"),
  sql<string>`importe::text`.as("importe"),
] as const;

export function aReintegro(f: FilaDeReintegro): ReintegroGuardado {
  return {
    id: f.id,
    proveedorId: f.proveedor_id,
    fechaDeCobro: f.fecha_de_cobro,
    importe: f.importe,
    motivo: f.motivo,
    claveIdempotencia: f.clave_idempotencia,
    huella: f.huella,
    anulaA: f.anula_a,
    motivoDeAnulacion: f.motivo_de_anulacion,
    registradoPor: f.registrado_por,
    registradoEn: f.registrado_en,
  };
}

export function crearRepositorioDeReintegros(db: Kysely<ComprasDb>): RepositorioDeReintegros {
  return {
    async porClave(empresa, clave) {
      const fila = await db
        .selectFrom("reintegro_de_proveedor")
        .select(COLUMNAS_DEL_REINTEGRO)
        .where("empresa_id", "=", empresa)
        .where("clave_idempotencia", "=", clave)
        .executeTakeFirst();
      return fila === undefined ? null : aReintegro(fila);
    },
    async obtener(empresa, id) {
      if (!esUuid(id)) return null;
      const fila = await db
        .selectFrom("reintegro_de_proveedor")
        .select(COLUMNAS_DEL_REINTEGRO)
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      return fila === undefined ? null : aReintegro(fila);
    },
    async insertar(empresa, alta) {
      const fila = await db
        .insertInto("reintegro_de_proveedor")
        .values({
          empresa_id: empresa,
          proveedor_id: alta.proveedorId,
          fecha_de_cobro: alta.fechaDeCobro,
          importe: alta.importe,
          motivo: alta.motivo,
          clave_idempotencia: alta.clave,
          huella: alta.huella,
          anula_a: null,
          motivo_de_anulacion: null,
          registrado_por: alta.registradoPor,
        })
        .onConflict((oc) => oc.doNothing())
        .returning("id")
        .executeTakeFirst();
      if (fila === undefined) return undefined;
      await db
        .insertInto("medio_de_reintegro")
        .values(
          alta.medios.map((m, i) => ({
            empresa_id: empresa,
            reintegro_id: fila.id,
            numero: i + 1,
            medio: m.medio,
            importe: m.importe,
          })),
        )
        .execute();
      return fila.id;
    },
    async mediosDe(empresa, reintegroId) {
      if (!esUuid(reintegroId)) return [];
      const filas = await db
        .selectFrom("medio_de_reintegro")
        .select(["medio", sql<string>`importe::text`.as("importe")])
        .where("empresa_id", "=", empresa)
        .where("reintegro_id", "=", reintegroId)
        .orderBy("numero")
        .execute();
      return filas.map((f) => {
        const medio = MEDIOS_DE_PAGO.find((m) => m === f.medio);
        if (medio === undefined) throw new RangeError(`medio de reintegro desconocido: ${f.medio}`);
        return { medio, importe: f.importe };
      });
    },
    async espejoDe(empresa, reintegroId) {
      if (!esUuid(reintegroId)) return null;
      const fila = await db
        .selectFrom("reintegro_de_proveedor")
        .select("id")
        .where("empresa_id", "=", empresa)
        .where("anula_a", "=", reintegroId)
        .executeTakeFirst();
      return fila?.id ?? null;
    },
    async anular(empresa, reintegro, espejo) {
      const fila = await db
        .insertInto("reintegro_de_proveedor")
        .values({
          empresa_id: empresa,
          proveedor_id: reintegro.proveedorId,
          fecha_de_cobro: reintegro.fechaDeCobro,
          importe: reintegro.importe,
          motivo: null,
          clave_idempotencia: espejo.clave,
          huella: espejo.huella,
          anula_a: reintegro.id,
          motivo_de_anulacion: espejo.motivo,
          registrado_por: espejo.por,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      return fila.id;
    },
  };
}
