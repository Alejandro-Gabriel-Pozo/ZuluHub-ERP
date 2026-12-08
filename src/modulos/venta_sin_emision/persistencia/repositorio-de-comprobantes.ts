import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { VentaSinEmisionDb } from "./esquema";

export type EstadoDeComprobante = "PENDIENTE_DE_COMPLETAR" | "REGISTRADO" | "ANULADO";

/** Un comprobante cargado tal como lo guarda la base: los importes son texto decimal en pesos (`numeric(18,2)`), las fechas `YYYY-MM-DD`. */
export type ComprobanteCargado = Readonly<{
  id: string;
  puntoId: string;
  sucursalId: string;
  clase: string;
  tipo: string;
  numero: number;
  fechaDelComprobante: string;
  fechaDeServicioDesde: string | null;
  fechaDeServicioHasta: string | null;
  fechaDeVencimientoDePago: string | null;
  clienteId: string | null;
  receptorDocumento: string | null;
  receptorNombre: string | null;
  facturaAsociadaId: string | null;
  reemplazaA: string | null;
  netoGravado: string | null;
  noGravado: string | null;
  exento: string | null;
  iva: string | null;
  total: string;
  medioDePagoId: string | null;
  aCuenta: boolean;
  referencia: string | null;
  cae: string | null;
  caeVencimiento: string | null;
  origen: "MANUAL" | "ARCA";
  estado: EstadoDeComprobante;
  fechaDeNegocio: string;
  registradoEn: Date;
  registradoPor: string;
  claveDeIdempotencia: string;
  huella: string;
  completadoPor: string | null;
  completadoEn: Date | null;
  anuladoPor: string | null;
  anuladoEn: Date | null;
  motivoDeAnulacion: string | null;
  version: number;
}>;

export type AltaDeComprobante = Readonly<{
  puntoId: string;
  sucursalId: string;
  clase: string;
  tipo: string;
  numero: number;
  fechaDelComprobante: string;
  fechaDeServicioDesde: string | null;
  fechaDeServicioHasta: string | null;
  fechaDeVencimientoDePago: string | null;
  clienteId: string | null;
  receptorDocumento: string | null;
  receptorNombre: string | null;
  facturaAsociadaId: string | null;
  reemplazaA: string | null;
  netoGravado: string;
  noGravado: string;
  exento: string;
  iva: string;
  total: string;
  medioDePagoId: string | null;
  aCuenta: boolean;
  referencia: string | null;
  cae: string | null;
  caeVencimiento: string | null;
  claveDeIdempotencia: string;
  huella: string;
  registradoPor: string;
}>;

export type LineaGuardada = Readonly<{
  numero: number;
  conceptoId: string;
  conceptoNombre: string;
  alicuota: string;
  neto: string;
  iva: string;
}>;

export type ImporteGuardado = Readonly<{ alicuota: string; neto: string; iva: string }>;

export type DesgloseParaCompletar = Readonly<{
  netoGravado: string;
  noGravado: string;
  exento: string;
  iva: string;
  medioDePagoId: string | null;
  aCuenta: boolean;
}>;

/**
 * Los comprobantes de venta cargados de la empresa (0154). El alta es `INSERT ... ON CONFLICT DO NOTHING` sobre las únicas de la tabla (la clave de idempotencia, el id y el número por
 * punto y tipo mientras no esté anulado): dos altas del mismo número a la vez dejan UN comprobante vigente, y quien pierde no recibe fila. Las líneas y los importes por alícuota entran en
 * la MISMA transacción que su cabecera (la base lo exige y verifica que cuadren al confirmar). Completar y anular cambian solo lo que cada transición permite; quién y cuándo los fija la
 * base o la persona del contexto firmado. Nada se borra.
 */
export interface RepositorioDeComprobantesCargados {
  /** `undefined` si ya había un comprobante con esa clave o uno vigente con ese número en el punto (no escribe nada). */
  insertar(empresa: EmpresaId, alta: AltaDeComprobante): Promise<ComprobanteCargado | undefined>;
  insertarLineas(
    empresa: EmpresaId,
    comprobanteId: string,
    lineas: readonly LineaGuardada[],
  ): Promise<void>;
  insertarImportes(
    empresa: EmpresaId,
    comprobanteId: string,
    importes: readonly ImporteGuardado[],
  ): Promise<void>;
  porClave(empresa: EmpresaId, clave: string): Promise<ComprobanteCargado | null>;
  /** El comprobante tomado `FOR UPDATE`: completarlo, anularlo o corregirlo a la vez se serializan. */
  bloquear(empresa: EmpresaId, id: string): Promise<ComprobanteCargado | null>;
  lineas(empresa: EmpresaId, comprobanteId: string): Promise<readonly LineaGuardada[]>;
  importes(empresa: EmpresaId, comprobanteId: string): Promise<readonly ImporteGuardado[]>;
  /** Completa un pendiente; `null` si la versión ya no es la esperada. */
  completar(
    empresa: EmpresaId,
    id: string,
    versionEsperada: number,
    desglose: DesgloseParaCompletar,
    persona: string,
  ): Promise<ComprobanteCargado | null>;
  /** Anula con su motivo (la hora la pone la base); `null` si la versión ya no es la esperada. */
  anular(
    empresa: EmpresaId,
    id: string,
    versionEsperada: number,
    persona: string,
    motivo: string,
  ): Promise<ComprobanteCargado | null>;
}

const COLUMNAS = [
  "id",
  "punto_de_venta_externo_id",
  "sucursal_id",
  "clase",
  "tipo",
  "numero",
  sql<string>`fecha_del_comprobante::text`.as("fecha_del_comprobante"),
  sql<string | null>`fecha_de_servicio_desde::text`.as("fecha_de_servicio_desde"),
  sql<string | null>`fecha_de_servicio_hasta::text`.as("fecha_de_servicio_hasta"),
  sql<string | null>`fecha_de_vencimiento_de_pago::text`.as("fecha_de_vencimiento_de_pago"),
  "cliente_id",
  "receptor_documento",
  "receptor_nombre",
  "factura_asociada_id",
  "reemplaza_a",
  sql<string | null>`neto_gravado::text`.as("neto_gravado"),
  sql<string | null>`no_gravado::text`.as("no_gravado"),
  sql<string | null>`exento::text`.as("exento"),
  sql<string | null>`iva::text`.as("iva"),
  sql<string>`total::text`.as("total"),
  "medio_de_pago_id",
  "a_cuenta",
  "referencia",
  "cae",
  sql<string | null>`cae_vencimiento::text`.as("cae_vencimiento"),
  "origen",
  "estado",
  sql<string>`fecha_negocio::text`.as("fecha_negocio"),
  "registrado_en",
  "registrado_por",
  "clave_idempotencia",
  "huella",
  "completado_por",
  "completado_en",
  "anulado_por",
  "anulado_en",
  "motivo_de_anulacion",
  "version",
] as const;

type Fila = {
  id: string;
  punto_de_venta_externo_id: string;
  sucursal_id: string;
  clase: string;
  tipo: string;
  numero: number;
  fecha_del_comprobante: string;
  fecha_de_servicio_desde: string | null;
  fecha_de_servicio_hasta: string | null;
  fecha_de_vencimiento_de_pago: string | null;
  cliente_id: string | null;
  receptor_documento: string | null;
  receptor_nombre: string | null;
  factura_asociada_id: string | null;
  reemplaza_a: string | null;
  neto_gravado: string | null;
  no_gravado: string | null;
  exento: string | null;
  iva: string | null;
  total: string;
  medio_de_pago_id: string | null;
  a_cuenta: boolean;
  referencia: string | null;
  cae: string | null;
  cae_vencimiento: string | null;
  origen: "MANUAL" | "ARCA";
  estado: EstadoDeComprobante;
  fecha_negocio: string;
  registrado_en: Date;
  registrado_por: string;
  clave_idempotencia: string;
  huella: string;
  completado_por: string | null;
  completado_en: Date | null;
  anulado_por: string | null;
  anulado_en: Date | null;
  motivo_de_anulacion: string | null;
  version: number;
};

const aComprobante = (f: Fila): ComprobanteCargado => ({
  id: f.id,
  puntoId: f.punto_de_venta_externo_id,
  sucursalId: f.sucursal_id,
  clase: f.clase,
  tipo: f.tipo,
  numero: f.numero,
  fechaDelComprobante: f.fecha_del_comprobante,
  fechaDeServicioDesde: f.fecha_de_servicio_desde,
  fechaDeServicioHasta: f.fecha_de_servicio_hasta,
  fechaDeVencimientoDePago: f.fecha_de_vencimiento_de_pago,
  clienteId: f.cliente_id,
  receptorDocumento: f.receptor_documento,
  receptorNombre: f.receptor_nombre,
  facturaAsociadaId: f.factura_asociada_id,
  reemplazaA: f.reemplaza_a,
  netoGravado: f.neto_gravado,
  noGravado: f.no_gravado,
  exento: f.exento,
  iva: f.iva,
  total: f.total,
  medioDePagoId: f.medio_de_pago_id,
  aCuenta: f.a_cuenta,
  referencia: f.referencia,
  cae: f.cae,
  caeVencimiento: f.cae_vencimiento,
  origen: f.origen,
  estado: f.estado,
  fechaDeNegocio: f.fecha_negocio,
  registradoEn: f.registrado_en,
  registradoPor: f.registrado_por,
  claveDeIdempotencia: f.clave_idempotencia,
  huella: f.huella,
  completadoPor: f.completado_por,
  completadoEn: f.completado_en,
  anuladoPor: f.anulado_por,
  anuladoEn: f.anulado_en,
  motivoDeAnulacion: f.motivo_de_anulacion,
  version: f.version,
});

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function crearRepositorioDeComprobantesCargados(
  db: Kysely<VentaSinEmisionDb>,
): RepositorioDeComprobantesCargados {
  return {
    async insertar(empresa, alta) {
      const fila = await db
        .insertInto("comprobante_de_venta_cargado")
        .values({
          empresa_id: empresa,
          punto_de_venta_externo_id: alta.puntoId,
          sucursal_id: alta.sucursalId,
          clase: alta.clase,
          tipo: alta.tipo,
          numero: alta.numero,
          fecha_del_comprobante: alta.fechaDelComprobante,
          fecha_de_servicio_desde: alta.fechaDeServicioDesde,
          fecha_de_servicio_hasta: alta.fechaDeServicioHasta,
          fecha_de_vencimiento_de_pago: alta.fechaDeVencimientoDePago,
          cliente_id: alta.clienteId,
          receptor_documento: alta.receptorDocumento,
          receptor_nombre: alta.receptorNombre,
          factura_asociada_id: alta.facturaAsociadaId,
          reemplaza_a: alta.reemplazaA,
          neto_gravado: alta.netoGravado,
          no_gravado: alta.noGravado,
          exento: alta.exento,
          iva: alta.iva,
          total: alta.total,
          medio_de_pago_id: alta.medioDePagoId,
          a_cuenta: alta.aCuenta,
          referencia: alta.referencia,
          cae: alta.cae,
          cae_vencimiento: alta.caeVencimiento,
          estado: "REGISTRADO",
          clave_idempotencia: alta.claveDeIdempotencia,
          huella: alta.huella,
          registrado_por: alta.registradoPor,
        })
        .onConflict((oc) => oc.doNothing())
        .returning(COLUMNAS)
        .executeTakeFirst();
      return fila === undefined ? undefined : aComprobante(fila);
    },

    async insertarLineas(empresa, comprobanteId, lineas) {
      if (lineas.length === 0) return;
      await db
        .insertInto("linea_de_venta_cargada")
        .values(
          lineas.map((l) => ({
            empresa_id: empresa,
            comprobante_id: comprobanteId,
            numero: l.numero,
            concepto_id: l.conceptoId,
            concepto_nombre: l.conceptoNombre,
            alicuota: l.alicuota,
            neto: l.neto,
            iva: l.iva,
          })),
        )
        .execute();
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
          })),
        )
        .execute();
    },

    async porClave(empresa, clave) {
      const fila = await db
        .selectFrom("comprobante_de_venta_cargado")
        .select(COLUMNAS)
        .where("empresa_id", "=", empresa)
        .where("clave_idempotencia", "=", clave)
        .executeTakeFirst();
      return fila === undefined ? null : aComprobante(fila);
    },

    async bloquear(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const fila = await db
        .selectFrom("comprobante_de_venta_cargado")
        .select(COLUMNAS)
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .forUpdate()
        .executeTakeFirst();
      return fila === undefined ? null : aComprobante(fila);
    },

    async lineas(empresa, comprobanteId) {
      const filas = await db
        .selectFrom("linea_de_venta_cargada")
        .select([
          "numero",
          "concepto_id",
          "concepto_nombre",
          "alicuota",
          sql<string>`neto::text`.as("neto"),
          sql<string>`iva::text`.as("iva"),
        ])
        .where("empresa_id", "=", empresa)
        .where("comprobante_id", "=", comprobanteId)
        .orderBy("numero")
        .execute();
      return filas.map((f) => ({
        numero: f.numero,
        conceptoId: f.concepto_id,
        conceptoNombre: f.concepto_nombre,
        alicuota: f.alicuota,
        neto: f.neto,
        iva: f.iva,
      }));
    },

    async importes(empresa, comprobanteId) {
      const filas = await db
        .selectFrom("importe_por_alicuota_de_venta_cargada")
        .select(["alicuota", sql<string>`neto::text`.as("neto"), sql<string>`iva::text`.as("iva")])
        .where("empresa_id", "=", empresa)
        .where("comprobante_id", "=", comprobanteId)
        .orderBy("alicuota")
        .execute();
      return filas.map((f) => ({ alicuota: f.alicuota, neto: f.neto, iva: f.iva }));
    },

    async completar(empresa, id, versionEsperada, desglose, persona) {
      const fila = await db
        .updateTable("comprobante_de_venta_cargado")
        .set({
          estado: "REGISTRADO",
          neto_gravado: desglose.netoGravado,
          no_gravado: desglose.noGravado,
          exento: desglose.exento,
          iva: desglose.iva,
          medio_de_pago_id: desglose.medioDePagoId,
          a_cuenta: desglose.aCuenta,
          completado_por: persona,
        })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("version", "=", versionEsperada)
        .where("estado", "=", "PENDIENTE_DE_COMPLETAR")
        .returning(COLUMNAS)
        .executeTakeFirst();
      return fila === undefined ? null : aComprobante(fila);
    },

    async anular(empresa, id, versionEsperada, persona, motivo) {
      const fila = await db
        .updateTable("comprobante_de_venta_cargado")
        .set({
          estado: "ANULADO",
          anulado_por: persona,
          anulado_en: sql<Date>`now()`,
          motivo_de_anulacion: motivo,
        })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("version", "=", versionEsperada)
        .returning(COLUMNAS)
        .executeTakeFirst();
      return fila === undefined ? null : aComprobante(fila);
    },
  };
}
