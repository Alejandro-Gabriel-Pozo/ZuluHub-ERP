import { sql, type Kysely } from "kysely";
import type { EmpresaId, PersonaId } from "../../../primitivas/identificadores/marca";
import { MEDIOS_DE_PAGO, type LineaDePago } from "../dominio/pago";
import {
  esTipoDeRetencion,
  type DatosDelCertificado,
  type RetencionPedida,
  type TipoDeRetencion,
} from "../dominio/retencion";
import type { TipoDePagoACuenta } from "../dominio/pago-a-cuenta";
import type { ComprasDb } from "./esquema";
import { esUuid } from "./filas";

export type PagoACuentaGuardado = Readonly<{
  id: string;
  proveedorId: string;
  tipo: TipoDePagoACuenta;
  /** `YYYY-MM-DD`. */
  fechaDePago: string;
  /** Texto decimal de 2 decimales: LO TRANSFERIDO (la suma de los medios). */
  importe: string;
  cajaId: string | null;
  motivoDeCaja: string | null;
  claveIdempotencia: string;
  huella: string;
  /** El pago que anula esta fila (si es el espejo). */
  anulaA: string | null;
  motivoDeAnulacion: string | null;
  registradoPor: string;
  registradoEn: Date;
}>;

export type RetencionGuardada = Readonly<{
  id: string;
  pagoId: string;
  numero: number;
  tipo: TipoDeRetencion;
  descripcion: string | null;
  importe: string;
  /** Los datos de la fila original (los vigentes son los de la última versión, si hay). */
  datos: DatosDelCertificado;
  anulaA: string | null;
  motivoDeAnulacion: string | null;
  /** ¿Ya tiene su espejo (se anuló sola o con su pago)? */
  anulada: boolean;
}>;

export type AltaDePagoACuenta = Readonly<{
  proveedorId: string;
  tipo: TipoDePagoACuenta;
  fechaDePago: string;
  importe: string;
  medios: readonly LineaDePago[];
  cajaId: string | null;
  motivoDeCaja: string | null;
  clave: string;
  huella: string;
  retenciones: readonly RetencionPedida[];
  registradoPor: PersonaId;
}>;

/**
 * El pago a cuenta y el anticipo (0133): cabecera, medios y retenciones, todo de solo inserción. `insertar` usa `ON CONFLICT DO NOTHING` y devuelve `undefined` si chocó con la clave de idempotencia (quien llama ya buscó antes); si
 * entra, escribe la cabecera, los medios y las retenciones en la misma transacción (la base exige que sumen al confirmar). Anular es una fila espejo del pago y una por cada retención vigente: la única de la base deja una sola.
 */
export interface RepositorioDePagosACuenta {
  porClave(empresa: EmpresaId, clave: string): Promise<PagoACuentaGuardado | null>;
  obtener(empresa: EmpresaId, id: string): Promise<PagoACuentaGuardado | null>;
  insertar(empresa: EmpresaId, alta: AltaDePagoACuenta): Promise<string | undefined>;
  /** Los medios del pago con su importe, en el orden de la lista de medios. */
  mediosDe(empresa: EmpresaId, pagoId: string): Promise<readonly LineaDePago[]>;
  /** Las retenciones ORIGINALES del pago por número (las anuladas también: su espejo se ve con `anuladaPor`). */
  retencionesDe(empresa: EmpresaId, pagoId: string): Promise<readonly RetencionGuardada[]>;
  /** El id del espejo que anuló el pago, o `null` si sigue vigente. */
  espejoDe(empresa: EmpresaId, pagoId: string): Promise<string | null>;
  /**
   * El espejo del pago y el de cada una de sus retenciones que no estén anuladas, en la misma transacción. Una anulación repetida choca con la única `(empresa, anula_a)` y la base lo dice (`pago_a_proveedor_anula_uk`).
   * Devuelve el id del espejo del pago.
   */
  anular(
    empresa: EmpresaId,
    pago: PagoACuentaGuardado,
    espejo: Readonly<{ por: PersonaId; motivo: string; clave: string; huella: string }>,
  ): Promise<string>;
}

type FilaDePago = {
  id: string;
  proveedor_id: string;
  tipo: string;
  fecha_de_pago: string;
  importe: string;
  caja_id: string | null;
  motivo_de_caja: string | null;
  clave_idempotencia: string;
  huella: string;
  anula_a: string | null;
  motivo_de_anulacion: string | null;
  registrado_por: string;
  registrado_en: Date;
};

export const COLUMNAS_DEL_PAGO = [
  "id",
  "proveedor_id",
  "tipo",
  "caja_id",
  "motivo_de_caja",
  "clave_idempotencia",
  "huella",
  "anula_a",
  "motivo_de_anulacion",
  "registrado_por",
  "registrado_en",
  sql<string>`fecha_de_pago::text`.as("fecha_de_pago"),
  sql<string>`importe::text`.as("importe"),
] as const;

export function aPago(f: FilaDePago): PagoACuentaGuardado {
  if (f.tipo !== "PAGO" && f.tipo !== "ANTICIPO") {
    throw new RangeError(`tipo de pago a cuenta desconocido: ${f.tipo}`);
  }
  return {
    id: f.id,
    proveedorId: f.proveedor_id,
    tipo: f.tipo,
    fechaDePago: f.fecha_de_pago,
    importe: f.importe,
    cajaId: f.caja_id,
    motivoDeCaja: f.motivo_de_caja,
    claveIdempotencia: f.clave_idempotencia,
    huella: f.huella,
    anulaA: f.anula_a,
    motivoDeAnulacion: f.motivo_de_anulacion,
    registradoPor: f.registrado_por,
    registradoEn: f.registrado_en,
  };
}

export const COLUMNAS_DE_RETENCION = [
  "r.id as id",
  "r.pago_id as pago_id",
  "r.numero as numero",
  "r.tipo as tipo",
  "r.descripcion as descripcion",
  "r.numero_de_certificado as numero_de_certificado",
  "r.regimen_o_codigo as regimen_o_codigo",
  "r.referencia as referencia",
  "r.anula_a as anula_a",
  "r.motivo_de_anulacion as motivo_de_anulacion",
  sql<string>`r.importe::text`.as("importe"),
  sql<string | null>`r.fecha_del_certificado::text`.as("fecha_del_certificado"),
  sql<string | null>`r.base::text`.as("base"),
  sql<string | null>`r.alicuota::text`.as("alicuota"),
] as const;

type FilaDeRetencion = {
  id: string;
  pago_id: string;
  numero: number;
  tipo: string;
  descripcion: string | null;
  numero_de_certificado: string | null;
  regimen_o_codigo: string | null;
  referencia: string | null;
  anula_a: string | null;
  motivo_de_anulacion: string | null;
  importe: string;
  fecha_del_certificado: string | null;
  base: string | null;
  alicuota: string | null;
};

export function aRetencion(f: FilaDeRetencion, anulada: boolean): RetencionGuardada {
  if (!esTipoDeRetencion(f.tipo)) throw new RangeError(`tipo de retención desconocido: ${f.tipo}`);
  return {
    id: f.id,
    pagoId: f.pago_id,
    numero: f.numero,
    tipo: f.tipo,
    descripcion: f.descripcion,
    importe: f.importe,
    datos: {
      numeroDeCertificado: f.numero_de_certificado,
      fechaDelCertificado: f.fecha_del_certificado,
      regimenOCodigo: f.regimen_o_codigo,
      base: f.base,
      alicuota: f.alicuota,
      referencia: f.referencia,
    },
    anulaA: f.anula_a,
    motivoDeAnulacion: f.motivo_de_anulacion,
    anulada,
  };
}

export function crearRepositorioDePagosACuenta(db: Kysely<ComprasDb>): RepositorioDePagosACuenta {
  async function leerPorClave(empresa: EmpresaId, clave: string) {
    const fila = await db
      .selectFrom("pago_a_proveedor")
      .select(COLUMNAS_DEL_PAGO)
      .where("empresa_id", "=", empresa)
      .where("clave_idempotencia", "=", clave)
      .executeTakeFirst();
    return fila === undefined ? null : aPago(fila);
  }
  return {
    porClave: leerPorClave,
    async obtener(empresa, id) {
      if (!esUuid(id)) return null;
      const fila = await db
        .selectFrom("pago_a_proveedor")
        .select(COLUMNAS_DEL_PAGO)
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      return fila === undefined ? null : aPago(fila);
    },
    async insertar(empresa, alta) {
      const fila = await db
        .insertInto("pago_a_proveedor")
        .values({
          empresa_id: empresa,
          proveedor_id: alta.proveedorId,
          tipo: alta.tipo,
          fecha_de_pago: alta.fechaDePago,
          importe: alta.importe,
          caja_id: alta.cajaId,
          motivo_de_caja: alta.motivoDeCaja,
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
        .insertInto("medio_de_pago_a_proveedor")
        .values(
          alta.medios.map((m, i) => ({
            empresa_id: empresa,
            pago_id: fila.id,
            numero: i + 1,
            medio: m.medio,
            importe: m.importe,
          })),
        )
        .execute();
      for (const [i, r] of alta.retenciones.entries()) {
        await db
          .insertInto("retencion_de_pago")
          .values({
            empresa_id: empresa,
            pago_id: fila.id,
            numero: i + 1,
            tipo: r.tipo,
            descripcion: r.descripcion,
            importe: r.importe,
            numero_de_certificado: r.datos.numeroDeCertificado,
            fecha_del_certificado: r.datos.fechaDelCertificado,
            regimen_o_codigo: r.datos.regimenOCodigo,
            base: r.datos.base,
            alicuota: r.datos.alicuota,
            referencia: r.datos.referencia,
            anula_a: null,
            motivo_de_anulacion: null,
            registrado_por: alta.registradoPor,
          })
          .execute();
      }
      return fila.id;
    },
    async mediosDe(empresa, pagoId) {
      if (!esUuid(pagoId)) return [];
      const filas = await db
        .selectFrom("medio_de_pago_a_proveedor")
        .select(["medio", sql<string>`importe::text`.as("importe")])
        .where("empresa_id", "=", empresa)
        .where("pago_id", "=", pagoId)
        .orderBy("numero")
        .execute();
      return filas.map((f) => {
        const medio = MEDIOS_DE_PAGO.find((m) => m === f.medio);
        if (medio === undefined) throw new RangeError(`medio de pago desconocido: ${f.medio}`);
        return { medio, importe: f.importe };
      });
    },
    async retencionesDe(empresa, pagoId) {
      if (!esUuid(pagoId)) return [];
      const filas = await db
        .selectFrom("retencion_de_pago as r")
        .select(COLUMNAS_DE_RETENCION)
        .where("r.empresa_id", "=", empresa)
        .where("r.pago_id", "=", pagoId)
        .orderBy("r.numero")
        .execute();
      const anuladas = new Set(filas.flatMap((f) => (f.anula_a === null ? [] : [f.anula_a])));
      return filas.filter((f) => f.anula_a === null).map((f) => aRetencion(f, anuladas.has(f.id)));
    },
    async espejoDe(empresa, pagoId) {
      if (!esUuid(pagoId)) return null;
      const fila = await db
        .selectFrom("pago_a_proveedor")
        .select("id")
        .where("empresa_id", "=", empresa)
        .where("anula_a", "=", pagoId)
        .executeTakeFirst();
      return fila?.id ?? null;
    },
    async anular(empresa, pago, espejo) {
      const fila = await db
        .insertInto("pago_a_proveedor")
        .values({
          empresa_id: empresa,
          proveedor_id: pago.proveedorId,
          tipo: pago.tipo,
          fecha_de_pago: pago.fechaDePago,
          importe: pago.importe,
          caja_id: null,
          motivo_de_caja: null,
          clave_idempotencia: espejo.clave,
          huella: espejo.huella,
          anula_a: pago.id,
          motivo_de_anulacion: espejo.motivo,
          registrado_por: espejo.por,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      // Las retenciones del pago que todavía no tienen su espejo (originales sin anular).
      const filas = await db
        .selectFrom("retencion_de_pago as r")
        .select([
          "r.id as id",
          "r.numero as numero",
          "r.tipo as tipo",
          "r.descripcion as descripcion",
          "r.anula_a as anula_a",
          sql<string>`r.importe::text`.as("importe"),
        ])
        .where("r.empresa_id", "=", empresa)
        .where("r.pago_id", "=", pago.id)
        .orderBy("r.numero")
        .execute();
      const yaAnuladas = new Set(filas.flatMap((r) => (r.anula_a === null ? [] : [r.anula_a])));
      const originales = filas.filter((r) => r.anula_a === null && !yaAnuladas.has(r.id));
      for (const r of originales) {
        await db
          .insertInto("retencion_de_pago")
          .values({
            empresa_id: empresa,
            pago_id: pago.id,
            numero: r.numero,
            tipo: r.tipo,
            descripcion: r.descripcion,
            importe: r.importe,
            numero_de_certificado: null,
            fecha_del_certificado: null,
            regimen_o_codigo: null,
            base: null,
            alicuota: null,
            referencia: null,
            anula_a: r.id,
            motivo_de_anulacion: espejo.motivo,
            registrado_por: espejo.por,
          })
          .execute();
      }
      return fila.id;
    },
  };
}
