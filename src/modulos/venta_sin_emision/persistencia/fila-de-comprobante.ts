import { sql } from "kysely";

/** Las columnas de un comprobante cargado y cómo se leen (las fechas y los importes como texto) y la forma del dato que sale. */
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

export const COLUMNAS_DE_COMPROBANTE = [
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

export const aComprobante = (f: Fila): ComprobanteCargado => ({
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
