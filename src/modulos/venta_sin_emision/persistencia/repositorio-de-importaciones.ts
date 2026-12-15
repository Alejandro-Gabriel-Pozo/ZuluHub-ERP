import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { VentaSinEmisionDb } from "./esquema";

/**
 * Las importaciones de comprobantes de ARCA y sus lotes (0154 y 0166). NO guarda el archivo: solo su sha256, las cantidades de la vista previa, quién la subió y, por lote, cuántas filas entraron y cuántas ya estaban.
 * Subir el MISMO archivo de nuevo devuelve la importación que ya había (`tomarOCrear` toma un candado de la transacción por empresa y huella: dos subidas a la vez dejan UNA). Un lote es la unidad atómica de la confirmación:
 * su clave primaria (empresa, importación, punto) es la idempotencia, así que confirmar dos veces el mismo lote o dos personas a la vez deja UN solo registro y quien pierde lee el resultado del otro. Las altas de los comprobantes
 * importados entran con `ON CONFLICT DO NOTHING` sobre las únicas de siempre (la clave del renglón y el número vigente por punto y tipo): quien pierde no recibe fila y la fila cuenta como «ya cargada».
 */

export type ImportacionGuardada = Readonly<{
  id: string;
  sha256: string;
  cantidadNuevas: number;
  cantidadYaCargadas: number;
  cantidadConProblemas: number;
  estado: "VISTA_PREVIA" | "CONFIRMADA" | "DESCARTADA";
  subidaPor: string;
}>;

export type LoteConfirmado = Readonly<{
  importacionId: string;
  puntoId: string;
  sucursalId: string;
  cantidadNuevas: number;
  cantidadYaCargadas: number;
  confirmadoPor: string;
}>;

export type AltaDeComprobanteImportado = Readonly<{
  puntoId: string;
  sucursalId: string;
  clase: string;
  tipo: string;
  numero: number;
  fechaDelComprobante: string;
  receptorDocumento: string | null;
  receptorNombre: string | null;
  receptorTipoDocumento: number | null;
  /** Los cuatro importes del desglose o ninguno (un tique entra solo con el total). */
  desglose: Readonly<{
    netoGravado: string;
    noGravado: string;
    exento: string;
    iva: string;
  }> | null;
  total: string;
  otrosTributos: string;
  ivaCalculado: string | null;
  diferenciaDeCierre: string | null;
  diferenciaDeIva: string | null;
  diferenciaConArca: boolean;
  reintegro: string | null;
  cae: string | null;
  importacionId: string;
  filaDeImportacion: number;
  claveDeIdempotencia: string;
  huella: string;
  registradoPor: string;
}>;

export type ImporteImportado = Readonly<{
  alicuota: string;
  neto: string;
  iva: string;
  ivaCalculado: string;
}>;

export interface RepositorioDeImportaciones {
  /** La importación de ese archivo (por su sha256) que ya tiene la empresa o, si no hay, una nueva con las cantidades de su vista previa. El candado vale hasta el fin de la transacción. */
  tomarOCrear(
    empresa: EmpresaId,
    alta: Readonly<{
      sha256: string;
      cantidadNuevas: number;
      cantidadYaCargadas: number;
      cantidadConProblemas: number;
      subidaPor: string;
    }>,
  ): Promise<Readonly<{ importacion: ImportacionGuardada; yaExistia: boolean }>>;
  porId(empresa: EmpresaId, id: string): Promise<ImportacionGuardada | null>;
  lotes(empresa: EmpresaId, importacionId: string): Promise<readonly LoteConfirmado[]>;
  loteDelPunto(
    empresa: EmpresaId,
    importacionId: string,
    puntoId: string,
  ): Promise<LoteConfirmado | null>;
  /** `undefined` si ese lote ya estaba (no escribe nada). */
  insertarLote(empresa: EmpresaId, lote: LoteConfirmado): Promise<LoteConfirmado | undefined>;
  /** Los `tipo:numero` de los comprobantes VIGENTES (no anulados) del punto con número dentro del rango: lo que ya está cargado. */
  numerosVigentes(
    empresa: EmpresaId,
    puntoId: string,
    desde: number,
    hasta: number,
  ): Promise<ReadonlySet<string>>;
  /** `undefined` si ya había uno con esa clave o uno vigente con ese número en el punto (no escribe nada). */
  insertarImportado(
    empresa: EmpresaId,
    alta: AltaDeComprobanteImportado,
  ): Promise<Readonly<{ id: string }> | undefined>;
  insertarImportes(
    empresa: EmpresaId,
    comprobanteId: string,
    importes: readonly ImporteImportado[],
  ): Promise<void>;
}

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const COLUMNAS_DE_IMPORTACION = [
  "id",
  "sha256",
  "cantidad_nuevas",
  "cantidad_ya_cargadas",
  "cantidad_con_problemas",
  "estado",
  "subida_por",
] as const;

type FilaDeImportacion = Readonly<{
  id: string;
  sha256: string;
  cantidad_nuevas: number;
  cantidad_ya_cargadas: number;
  cantidad_con_problemas: number;
  estado: "VISTA_PREVIA" | "CONFIRMADA" | "DESCARTADA";
  subida_por: string;
}>;

const aImportacion = (f: FilaDeImportacion): ImportacionGuardada => ({
  id: f.id,
  sha256: f.sha256,
  cantidadNuevas: f.cantidad_nuevas,
  cantidadYaCargadas: f.cantidad_ya_cargadas,
  cantidadConProblemas: f.cantidad_con_problemas,
  estado: f.estado,
  subidaPor: f.subida_por,
});

type FilaDeLote = Readonly<{
  importacion_id: string;
  punto_de_venta_externo_id: string;
  sucursal_id: string;
  cantidad_nuevas: number;
  cantidad_ya_cargadas: number;
  confirmado_por: string;
}>;

const COLUMNAS_DE_LOTE = [
  "importacion_id",
  "punto_de_venta_externo_id",
  "sucursal_id",
  "cantidad_nuevas",
  "cantidad_ya_cargadas",
  "confirmado_por",
] as const;

const aLote = (f: FilaDeLote): LoteConfirmado => ({
  importacionId: f.importacion_id,
  puntoId: f.punto_de_venta_externo_id,
  sucursalId: f.sucursal_id,
  cantidadNuevas: f.cantidad_nuevas,
  cantidadYaCargadas: f.cantidad_ya_cargadas,
  confirmadoPor: f.confirmado_por,
});

export function crearRepositorioDeImportaciones(
  db: Kysely<VentaSinEmisionDb>,
): RepositorioDeImportaciones {
  return {
    async tomarOCrear(empresa, alta) {
      // El mismo archivo de la misma empresa se serializa: sin este candado dos subidas a la vez crearían dos importaciones (la tabla no tiene una única por huella).
      await sql`select pg_advisory_xact_lock(hashtextextended(${`importacion:${empresa}:${alta.sha256}`}, 0))`.execute(
        db,
      );
      const existente = await db
        .selectFrom("importacion_de_comprobantes")
        .select(COLUMNAS_DE_IMPORTACION)
        .where("empresa_id", "=", empresa)
        .where("sha256", "=", alta.sha256)
        .where("estado", "<>", "DESCARTADA")
        .orderBy("subida_en")
        .limit(1)
        .executeTakeFirst();
      if (existente !== undefined) return { importacion: aImportacion(existente), yaExistia: true };
      const creada = await db
        .insertInto("importacion_de_comprobantes")
        .values({
          empresa_id: empresa,
          sha256: alta.sha256,
          cantidad_nuevas: alta.cantidadNuevas,
          cantidad_ya_cargadas: alta.cantidadYaCargadas,
          cantidad_con_problemas: alta.cantidadConProblemas,
          subida_por: alta.subidaPor,
        })
        .returning(COLUMNAS_DE_IMPORTACION)
        .executeTakeFirstOrThrow();
      return { importacion: aImportacion(creada), yaExistia: false };
    },

    async porId(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const fila = await db
        .selectFrom("importacion_de_comprobantes")
        .select(COLUMNAS_DE_IMPORTACION)
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      return fila === undefined ? null : aImportacion(fila);
    },

    async lotes(empresa, importacionId) {
      if (!ES_UUID.test(importacionId)) return [];
      const filas = await db
        .selectFrom("lote_de_importacion")
        .select(COLUMNAS_DE_LOTE)
        .where("empresa_id", "=", empresa)
        .where("importacion_id", "=", importacionId)
        .orderBy("confirmado_en")
        .execute();
      return filas.map(aLote);
    },

    async loteDelPunto(empresa, importacionId, puntoId) {
      if (!ES_UUID.test(importacionId) || !ES_UUID.test(puntoId)) return null;
      const fila = await db
        .selectFrom("lote_de_importacion")
        .select(COLUMNAS_DE_LOTE)
        .where("empresa_id", "=", empresa)
        .where("importacion_id", "=", importacionId)
        .where("punto_de_venta_externo_id", "=", puntoId)
        .executeTakeFirst();
      return fila === undefined ? null : aLote(fila);
    },

    async insertarLote(empresa, lote) {
      const fila = await db
        .insertInto("lote_de_importacion")
        .values({
          empresa_id: empresa,
          importacion_id: lote.importacionId,
          punto_de_venta_externo_id: lote.puntoId,
          sucursal_id: lote.sucursalId,
          cantidad_nuevas: lote.cantidadNuevas,
          cantidad_ya_cargadas: lote.cantidadYaCargadas,
          confirmado_por: lote.confirmadoPor,
        })
        .onConflict((oc) => oc.doNothing())
        .returning(COLUMNAS_DE_LOTE)
        .executeTakeFirst();
      return fila === undefined ? undefined : aLote(fila);
    },

    async numerosVigentes(empresa, puntoId, desde, hasta) {
      if (!ES_UUID.test(puntoId)) return new Set();
      const filas = await db
        .selectFrom("comprobante_de_venta_cargado")
        .select(["tipo", "numero"])
        .where("empresa_id", "=", empresa)
        .where("punto_de_venta_externo_id", "=", puntoId)
        .where("estado", "<>", "ANULADO")
        .where("numero", ">=", desde)
        .where("numero", "<=", hasta)
        .execute();
      return new Set(filas.map((f) => `${f.tipo}:${String(f.numero)}`));
    },

    async insertarImportado(empresa, a) {
      const fila = await db
        .insertInto("comprobante_de_venta_cargado")
        .values({
          empresa_id: empresa,
          punto_de_venta_externo_id: a.puntoId,
          sucursal_id: a.sucursalId,
          clase: a.clase,
          tipo: a.tipo,
          numero: a.numero,
          fecha_del_comprobante: a.fechaDelComprobante,
          receptor_documento: a.receptorDocumento,
          receptor_nombre: a.receptorNombre,
          receptor_tipo_documento: a.receptorTipoDocumento,
          neto_gravado: a.desglose?.netoGravado ?? null,
          no_gravado: a.desglose?.noGravado ?? null,
          exento: a.desglose?.exento ?? null,
          iva: a.desglose?.iva ?? null,
          total: a.total,
          otros_tributos: a.otrosTributos,
          iva_calculado: a.ivaCalculado,
          diferencia_de_cierre: a.diferenciaDeCierre,
          diferencia_de_iva: a.diferenciaDeIva,
          diferencia_con_arca: a.diferenciaConArca,
          reintegro: a.reintegro,
          cae: a.cae,
          origen: "ARCA",
          importacion_id: a.importacionId,
          fila_de_importacion: a.filaDeImportacion,
          estado: "PENDIENTE_DE_COMPLETAR",
          clave_idempotencia: a.claveDeIdempotencia,
          huella: a.huella,
          registrado_por: a.registradoPor,
        })
        .onConflict((oc) => oc.doNothing())
        .returning("id")
        .executeTakeFirst();
      return fila === undefined ? undefined : { id: fila.id };
    },

    async insertarImportes(empresa, comprobanteId, importes) {
      if (importes.length === 0) return;
      await db
        .insertInto("importe_por_alicuota_de_venta_cargada")
        .values(
          importes.map((i) => ({
            empresa_id: empresa,
            comprobante_id: comprobanteId,
            alicuota: i.alicuota,
            neto: i.neto,
            iva: i.iva,
            iva_calculado: i.ivaCalculado,
          })),
        )
        .execute();
    },
  };
}
