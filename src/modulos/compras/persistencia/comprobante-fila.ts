import { sql } from "kysely";
import { esTipoDeComprobanteDeProveedor } from "../dominio/comprobante";
import { esSelloDeNivelDelComprobante } from "../dominio/niveles";
import type { SelloDeNivelDelComprobante } from "../dominio/niveles";
import type { TipoDeComprobanteDeProveedor } from "../dominio/comprobante";

/** Las columnas de un comprobante, la fila que vuelve de la base y su paso al `ComprobanteGuardado` (separado del repositorio para no pasar del tope de líneas por archivo). */
export type EstadoDeComprobante = "REGISTRADO" | "ANULADO";

export type ComprobanteGuardado = Readonly<{
  /** 0333: cargada sin datos fiscales confirmados de la empresa. */
  datosFiscalesSinConfirmar: boolean;
  /** La anotación de una factura en dólares (0334); la base guarda los dos o ninguno. */
  enDolares: Readonly<{ totalOriginal: string; cotizacion: string }> | null;
  /** El mes `AAAA-MM-01` al que se imputa el gasto para los informes, si se eligió otro que el del comprobante. */
  periodoDelGasto: string | null;
  id: string;
  proveedorId: string;
  clase: string;
  /** La factura que corrige (solo una nota de crédito). */
  comprobanteAsociadoId: string | null;
  /** La factura anulada que esta factura reemplaza (NOTAS-2); `null` en las demás. */
  reemplazaAId: string | null;
  /** La sucursal desde la que se cargó (0147, DEC-COM-167); `null` en lo cargado antes o si quien cargó no tenía alcance de una sola sucursal: solo quien tiene TODAS lo anula (DEC-COM-165). */
  sucursalDeCargaId: string | null;
  tipo: TipoDeComprobanteDeProveedor | null;
  puntoDeVenta: number | null;
  numero: number | null;
  fechaDelComprobante: string | null;
  fechaDeVencimientoDePago: string | null;
  netoGravado: string;
  noGravado: string;
  exento: string;
  iva: string;
  tributosTotal: string;
  creditoFiscalComputable: string;
  totalCalculado: string;
  totalSegunFactura: string;
  proveedorCuit: string | null;
  proveedorRazonSocial: string;
  letraNoEsperada: boolean;
  nivel: SelloDeNivelDelComprobante;
  esAtajo: boolean;
  estado: EstadoDeComprobante;
  fechaNegocio: string;
  claveIdempotencia: string;
  huella: string;
  registradoPor: string;
  /** Cuándo se cargó (0037: `registrado_en`, la pone la base). */
  registradoEn: Date;
  anuladoPor: string | null;
  anuladoEn: Date | null;
  motivoDeAnulacion: string | null;
  version: number;
}>;

export const COLUMNAS = [
  "id",
  "proveedor_id",
  "clase",
  "comprobante_asociado_id",
  "reemplaza_a_id",
  "sucursal_de_carga_id",
  "tipo",
  "punto_de_venta",
  "numero",
  "neto_gravado",
  "no_gravado",
  "exento",
  "iva",
  "tributos_total",
  "credito_fiscal_computable",
  "total_calculado",
  "total_segun_factura",
  "proveedor_cuit",
  "proveedor_razon_social",
  "letra_no_esperada",
  "nivel",
  "es_atajo",
  "estado",
  "clave_idempotencia",
  "huella",
  "registrado_por",
  "registrado_en",
  "anulado_por",
  "anulado_en",
  "motivo_de_anulacion",
  "version",
  "datos_fiscales_sin_confirmar",
  "total_original",
  "cotizacion",
  sql<string | null>`periodo_del_gasto::text`.as("periodo_del_gasto"),
  sql<string | null>`fecha_del_comprobante::text`.as("fecha_del_comprobante"),
  sql<string | null>`fecha_de_vencimiento_de_pago::text`.as("fecha_de_vencimiento_de_pago"),
  sql<string>`fecha_negocio::text`.as("fecha_negocio"),
] as const;

export type Fila = {
  id: string;
  proveedor_id: string;
  clase: string;
  comprobante_asociado_id: string | null;
  reemplaza_a_id: string | null;
  sucursal_de_carga_id: string | null;
  tipo: string | null;
  punto_de_venta: number | null;
  numero: number | null;
  fecha_del_comprobante: string | null;
  fecha_de_vencimiento_de_pago: string | null;
  neto_gravado: string;
  no_gravado: string;
  exento: string;
  iva: string;
  tributos_total: string;
  credito_fiscal_computable: string;
  total_calculado: string;
  total_segun_factura: string;
  proveedor_cuit: string | null;
  proveedor_razon_social: string;
  letra_no_esperada: boolean;
  nivel: string;
  es_atajo: boolean;
  estado: string;
  fecha_negocio: string;
  clave_idempotencia: string;
  huella: string;
  registrado_por: string;
  registrado_en: Date;
  anulado_por: string | null;
  anulado_en: Date | null;
  motivo_de_anulacion: string | null;
  version: number;
  datos_fiscales_sin_confirmar: boolean;
  total_original: string | null;
  cotizacion: string | null;
  periodo_del_gasto: string | null;
};

export function aComprobante(f: Fila): ComprobanteGuardado {
  if (!esSelloDeNivelDelComprobante(f.nivel)) {
    throw new RangeError(`nivel de compra desconocido: ${f.nivel}`);
  }
  if (f.estado !== "REGISTRADO" && f.estado !== "ANULADO") {
    throw new RangeError(`estado de comprobante desconocido: ${f.estado}`);
  }
  if (f.tipo !== null && !esTipoDeComprobanteDeProveedor(f.tipo)) {
    throw new RangeError(`tipo de comprobante desconocido: ${f.tipo}`);
  }
  return {
    id: f.id,
    proveedorId: f.proveedor_id,
    clase: f.clase,
    comprobanteAsociadoId: f.comprobante_asociado_id,
    reemplazaAId: f.reemplaza_a_id,
    sucursalDeCargaId: f.sucursal_de_carga_id,
    tipo: f.tipo,
    puntoDeVenta: f.punto_de_venta,
    numero: f.numero,
    fechaDelComprobante: f.fecha_del_comprobante,
    fechaDeVencimientoDePago: f.fecha_de_vencimiento_de_pago,
    netoGravado: f.neto_gravado,
    noGravado: f.no_gravado,
    exento: f.exento,
    iva: f.iva,
    tributosTotal: f.tributos_total,
    creditoFiscalComputable: f.credito_fiscal_computable,
    totalCalculado: f.total_calculado,
    totalSegunFactura: f.total_segun_factura,
    proveedorCuit: f.proveedor_cuit,
    proveedorRazonSocial: f.proveedor_razon_social,
    letraNoEsperada: f.letra_no_esperada,
    nivel: f.nivel,
    esAtajo: f.es_atajo,
    estado: f.estado,
    fechaNegocio: f.fecha_negocio,
    claveIdempotencia: f.clave_idempotencia,
    huella: f.huella,
    registradoPor: f.registrado_por,
    registradoEn: f.registrado_en,
    anuladoPor: f.anulado_por,
    anuladoEn: f.anulado_en,
    motivoDeAnulacion: f.motivo_de_anulacion,
    version: f.version,
    datosFiscalesSinConfirmar: f.datos_fiscales_sin_confirmar,
    enDolares:
      f.total_original === null || f.cotizacion === null
        ? null
        : { totalOriginal: f.total_original, cotizacion: f.cotizacion },
    periodoDelGasto: f.periodo_del_gasto,
  };
}
