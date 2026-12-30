import {
  MAXIMO_DE_TICKETS_POR_FACTURA,
  type EleccionDeTickets,
} from "../primitivas/cuentas/eleccion-de-tickets";
import { z } from "zod";
import {
  BYTES_MAXIMOS_DEL_ARCHIVO,
  LINEAS_MAXIMAS_POR_COMPROBANTE,
  MAXIMO_DE_COBROS_POR_COMPROBANTE,
} from "../modulos/venta_sin_emision/publico";
import type { Resultado } from "../primitivas/resultado/resultado";
import {
  decimal,
  entero,
  identificador,
  leer,
  texto,
  type ErrorDeEntrada,
} from "./entradas-de-facturacion";

/**
 * La frontera de las pantallas de configuración de «Comprobantes de venta cargados» (CVC-3a): de lo que manda el navegador a lo que reciben los casos de uso de los puntos de venta externos y de los conceptos.
 * Lista de permitidos: solo se toman las claves declaradas (`strictObject`); cualquier otra (`empresaId`, `creadoPor`, `estado`, `activo`, …) hace inválido el pedido y no llega. La empresa y quién actúa los pone
 * el servidor. De las listas solo sale si se piden los desactivados. Acá solo la forma; que el número, el tipo, la alícuota o el nombre sean válidos para el negocio lo decide el caso de uso, dentro de la transacción.
 * Previene: que el navegador fije a qué empresa pertenece un punto o un concepto, a nombre de quién se crea, o desactive con una versión inventada. Chequeo: `entradas-de-venta-sin-emision.test.ts`.
 */

export type EntradaWebDeAltaDePunto = Readonly<{
  clave: string;
  emisorId: string;
  sucursalId: string;
  numero: number;
  numerosIniciales: readonly Readonly<{ tipo: string; numero: number }>[];
}>;
export type EntradaWebDeCambiarEstadoDePunto = Readonly<{
  puntoId: string;
  versionEsperada: number;
}>;
export type EntradaWebDeCorregirNumeroInicial = Readonly<{
  puntoId: string;
  tipo: string;
  numero: number;
}>;
export type EntradaWebDeCrearConcepto = Readonly<{
  clave: string;
  nombre: string;
  alicuotaPorDefecto: string;
}>;
export type EntradaWebDeDesactivarConcepto = Readonly<{
  conceptoId: string;
  versionEsperada: number;
}>;
export type EntradaWebDeLista = Readonly<{ incluirDesactivados?: boolean | undefined }>;
export type EntradaWebDeLaListaDeComprobantes = Readonly<{
  sucursalElegida?: string | undefined;
  estado?: "CARGADO" | "ANULADO" | undefined;
  puntoDeVentaExternoId?: string | undefined;
  desde?: string | undefined;
  hasta?: string | undefined;
  orden?: "ASCENDENTE" | "DESCENDENTE" | undefined;
  despuesDe?: string | undefined;
}>;
export type EntradaWebDelDetalleDelComprobante = Readonly<{ comprobanteId: string }>;
export type EntradaWebDeAnularComprobante = Readonly<{
  comprobanteId: string;
  versionEsperada: number;
  motivo: string;
}>;
export type EntradaWebDeCorregirComprobante = Readonly<z.infer<typeof formaDeCorregirComprobante>>;
export type EntradaWebDeLosDatosParaCargar = Readonly<{
  sucursalElegida?: string | undefined;
  fecha?: string | undefined;
}>;
export type EntradaWebDeLasFacturasParaUnaNota = Readonly<{
  sucursalElegida?: string | undefined;
  numero?: number | undefined;
  texto?: string | undefined;
}>;
export type EntradaWebDelTopeDelComprobante = Readonly<{ fecha: string; total: string }>;
/** Lo que manda el formulario de la carga manual (CVC-3c). `sucursalElegida` es la sucursal en la que trabaja la persona: el punto tiene que ser de ella. NO hay `CONSERVAR` (solo corregir lo usa) ni campos de auditoría. */
export type EntradaWebDeCargarComprobante = Readonly<{
  clave: string;
  sucursalElegida: string;
  puntoId: string;
  tipo: string;
  numero: number;
  fecha: string;
  clienteId?: string | null | undefined;
  receptorDocumento?: string | null | undefined;
  receptorNombre?: string | null | undefined;
  facturaAsociadaId?: string | null | undefined;
  lineas: readonly Readonly<{ conceptoId: string; alicuota: string; importe: string }>[];
  total: string;
  cobro:
    | Readonly<{ tipo: "MEDIO"; medioDePagoId: string }>
    | Readonly<{ tipo: "A_CUENTA" }>
    | Readonly<{
        tipo: "COBROS";
        cobros: readonly Readonly<{ cobroId: string; importeCubierto: string }>[];
      }>;
  referencia?: string | null | undefined;
  cae?: string | null | undefined;
  caeVencimiento?: string | null | undefined;
  fechaDeServicioDesde?: string | null | undefined;
  fechaDeServicioHasta?: string | null | undefined;
  fechaDeVencimientoDePago?: string | null | undefined;
  tickets?: EleccionDeTickets | null | undefined;
}>;

/** Los tipos de comprobante de una venta cargada son pocos (doce, con el tique y la factura T): el límite de la lista acota el pedido; cuáles son válidos lo decide el caso de uso. */
const MAXIMO_DE_NUMEROS_INICIALES = 12;

const tipo = texto;
const formaDeAlta = z.strictObject({
  clave: texto,
  emisorId: identificador,
  sucursalId: identificador,
  numero: entero,
  numerosIniciales: z
    .array(z.strictObject({ tipo, numero: entero }))
    .max(MAXIMO_DE_NUMEROS_INICIALES),
});
const formaDeCambiarEstado = z.strictObject({ puntoId: identificador, versionEsperada: entero });
const formaDeCorregirInicial = z.strictObject({ puntoId: identificador, tipo, numero: entero });
const formaDeCrearConcepto = z.strictObject({
  clave: texto,
  nombre: texto,
  alicuotaPorDefecto: texto,
});
const formaDeDesactivarConcepto = z.strictObject({
  conceptoId: identificador,
  versionEsperada: entero,
});
const formaDeLista = z.strictObject({ incluirDesactivados: z.boolean().optional() });
/** Una fecha de filtro llega como `AAAA-MM-DD`; que sea un día real del calendario y que `desde` no pase de `hasta` lo decide la consulta. */
const fechaDeFiltro = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const formaDeLaListaDeComprobantes = z.strictObject({
  sucursalElegida: identificador.optional(),
  estado: z.enum(["CARGADO", "ANULADO"]).optional(),
  puntoDeVentaExternoId: identificador.optional(),
  desde: fechaDeFiltro.optional(),
  hasta: fechaDeFiltro.optional(),
  orden: z.enum(["ASCENDENTE", "DESCENDENTE"]).optional(),
  despuesDe: identificador.optional(),
});
/** CVC-5: la exportación. Solo la forma: el período es obligatorio (sin él no hay archivo) y el formato es de una lista cerrada; la fecha real y que `desde` no pase de `hasta` lo decide el caso de uso. */
const formaDeExportarComprobantes = z.strictObject({
  sucursalElegida: identificador.optional(),
  desde: fechaDeFiltro,
  hasta: fechaDeFiltro,
  formato: z.enum(["xlsx", "csv"]).optional(),
});
const formaDelDetalle = z.strictObject({ comprobanteId: identificador });
/** CVC-3c-1: las lecturas del formulario de carga. Solo la forma; la fecha real, el rango del número, el largo de la búsqueda y el importe los decide la consulta. */
const formaDeLosDatosParaCargar = z.strictObject({
  sucursalElegida: identificador.optional(),
  fecha: fechaDeFiltro.optional(),
});
const formaDeLasFacturasParaUnaNota = z.strictObject({
  sucursalElegida: identificador.optional(),
  numero: entero.optional(),
  texto: texto.optional(),
});
// 0242: el campo «Cliente» y los tickets que la factura puede incluir.
const formaDeBuscarClientes = z.strictObject({ texto: texto });
const formaDeLosTickets = z.strictObject({
  clienteId: identificador,
  sucursalElegida: identificador.optional(),
  fecha: fechaDeFiltro,
  exceptoComprobanteId: identificador.optional(),
});
const formaDeLaEleccionDeTickets = z.discriminatedUnion("eleccion", [
  z.strictObject({
    eleccion: z.literal("INCLUYE"),
    ticketIds: z.array(identificador).min(1).max(MAXIMO_DE_TICKETS_POR_FACTURA),
  }),
  z.strictObject({ eleccion: z.literal("DEUDA_NUEVA") }),
]);
const formaDelTope = z.strictObject({ fecha: fechaDeFiltro, total: texto });
const formaDeLaLinea = z.strictObject({
  conceptoId: identificador,
  alicuota: texto,
  importe: decimal,
});
const losCobros = z
  .array(z.strictObject({ cobroId: identificador, importeCubierto: decimal }))
  .min(1)
  .max(MAXIMO_DE_COBROS_POR_COMPROBANTE);
const cobroConCobros = z.strictObject({ tipo: z.literal("COBROS"), cobros: losCobros });
const formaDelCobro = z.discriminatedUnion("tipo", [
  z.strictObject({ tipo: z.literal("MEDIO"), medioDePagoId: identificador }),
  z.strictObject({ tipo: z.literal("A_CUENTA") }),
  cobroConCobros,
]);
const formaDeCargarComprobante = z.strictObject({
  clave: texto,
  sucursalElegida: identificador,
  puntoId: identificador,
  tipo: texto,
  numero: entero,
  fecha: fechaDeFiltro,
  clienteId: identificador.nullable().optional(),
  receptorDocumento: texto.nullable().optional(),
  receptorNombre: texto.nullable().optional(),
  facturaAsociadaId: identificador.nullable().optional(),
  lineas: z.array(formaDeLaLinea).min(1).max(LINEAS_MAXIMAS_POR_COMPROBANTE),
  total: decimal,
  cobro: formaDelCobro,
  tickets: formaDeLaEleccionDeTickets.nullable().optional(),
  referencia: texto.nullable().optional(),
  cae: texto.nullable().optional(),
  caeVencimiento: fechaDeFiltro.nullable().optional(),
  fechaDeServicioDesde: fechaDeFiltro.nullable().optional(),
  fechaDeServicioHasta: fechaDeFiltro.nullable().optional(),
  fechaDeVencimientoDePago: fechaDeFiltro.nullable().optional(),
});

/** CVC-3d-1: anular y corregir. La clave del comprobante nuevo la fija la pantalla al abrirse; el comprobante y la versión que se vio los liga la página. Lo corregido es lo que dice el papel, con las mismas formas que una carga y con la opción de conservar el cobro. */
const formaDeAnularComprobante = z.strictObject({
  comprobanteId: identificador,
  versionEsperada: entero,
  motivo: texto,
});
const formaDelCobroDeLaCorreccion = z.discriminatedUnion("tipo", [
  z.strictObject({ tipo: z.literal("MEDIO"), medioDePagoId: identificador }),
  z.strictObject({ tipo: z.literal("A_CUENTA") }),
  z.strictObject({ tipo: z.literal("CONSERVAR") }),
  cobroConCobros,
]);
const formaDeCorregirComprobante = z.strictObject({
  clave: texto,
  comprobanteId: identificador,
  versionEsperada: entero,
  motivo: texto,
  corregido: z.strictObject({
    puntoId: identificador,
    tipo: texto,
    numero: entero,
    fecha: fechaDeFiltro,
    clienteId: identificador.nullable().optional(),
    receptorDocumento: texto.nullable().optional(),
    receptorNombre: texto.nullable().optional(),
    facturaAsociadaId: identificador.nullable().optional(),
    lineas: z.array(formaDeLaLinea).min(1).max(LINEAS_MAXIMAS_POR_COMPROBANTE),
    total: decimal,
    cobro: formaDelCobroDeLaCorreccion,
    tickets: formaDeLaEleccionDeTickets.nullable().optional(),
    referencia: texto.nullable().optional(),
    cae: texto.nullable().optional(),
    caeVencimiento: fechaDeFiltro.nullable().optional(),
    fechaDeServicioDesde: fechaDeFiltro.nullable().optional(),
    fechaDeServicioHasta: fechaDeFiltro.nullable().optional(),
    fechaDeVencimientoDePago: fechaDeFiltro.nullable().optional(),
  }),
});

/** CVC-7b: el archivo que sube la persona (bytes, con tope de tamaño) y, al confirmar, la importación vista y el punto del lote. Nada más: ni empresa, ni quién, ni el sha256 (lo calcula el servidor del archivo que llega). */
const archivoDeArca = z
  .instanceof(Uint8Array)
  .refine((b) => b.length > 0 && b.length <= BYTES_MAXIMOS_DEL_ARCHIVO);
const formaDeImportarArchivo = z.strictObject({
  sucursalElegida: identificador.optional(),
  archivo: archivoDeArca,
});
const formaDeConfirmarLoteDelArchivo = z.strictObject({
  sucursalElegida: identificador.optional(),
  importacionId: identificador,
  puntoDeVenta: entero,
  archivo: archivoDeArca,
});
export type EntradaWebDeImportarArchivo = Readonly<z.infer<typeof formaDeImportarArchivo>>;
export type EntradaWebDeConfirmarLoteDelArchivo = Readonly<
  z.infer<typeof formaDeConfirmarLoteDelArchivo>
>;
export function entradaDeImportarArchivo(
  crudo: unknown,
): Resultado<EntradaWebDeImportarArchivo, ErrorDeEntrada> {
  return leer(formaDeImportarArchivo, crudo);
}
export function entradaDeConfirmarLoteDelArchivo(
  crudo: unknown,
): Resultado<EntradaWebDeConfirmarLoteDelArchivo, ErrorDeEntrada> {
  return leer(formaDeConfirmarLoteDelArchivo, crudo);
}

export function entradaDeAltaDePunto(
  crudo: unknown,
): Resultado<EntradaWebDeAltaDePunto, ErrorDeEntrada> {
  return leer(formaDeAlta, crudo);
}
export function entradaDeCambiarEstadoDePunto(
  crudo: unknown,
): Resultado<EntradaWebDeCambiarEstadoDePunto, ErrorDeEntrada> {
  return leer(formaDeCambiarEstado, crudo);
}
export function entradaDeCorregirNumeroInicial(
  crudo: unknown,
): Resultado<EntradaWebDeCorregirNumeroInicial, ErrorDeEntrada> {
  return leer(formaDeCorregirInicial, crudo);
}
export function entradaDeCrearConcepto(
  crudo: unknown,
): Resultado<EntradaWebDeCrearConcepto, ErrorDeEntrada> {
  return leer(formaDeCrearConcepto, crudo);
}
export function entradaDeDesactivarConcepto(
  crudo: unknown,
): Resultado<EntradaWebDeDesactivarConcepto, ErrorDeEntrada> {
  return leer(formaDeDesactivarConcepto, crudo);
}
export function entradaDeLista(crudo: unknown): Resultado<EntradaWebDeLista, ErrorDeEntrada> {
  return leer(formaDeLista, crudo ?? {});
}
export function entradaDeLaListaDeComprobantes(
  crudo: unknown,
): Resultado<EntradaWebDeLaListaDeComprobantes, ErrorDeEntrada> {
  return leer(formaDeLaListaDeComprobantes, crudo ?? {});
}
export type EntradaWebDeExportarComprobantes = Readonly<{
  sucursalElegida?: string | undefined;
  desde: string;
  hasta: string;
  formato?: "xlsx" | "csv" | undefined;
}>;
export function entradaDeExportarComprobantes(
  crudo: unknown,
): Resultado<EntradaWebDeExportarComprobantes, ErrorDeEntrada> {
  return leer(formaDeExportarComprobantes, crudo);
}
export function entradaDelDetalleDelComprobante(
  crudo: unknown,
): Resultado<EntradaWebDelDetalleDelComprobante, ErrorDeEntrada> {
  return leer(formaDelDetalle, crudo);
}
export function entradaDeLosDatosParaCargar(
  crudo: unknown,
): Resultado<EntradaWebDeLosDatosParaCargar, ErrorDeEntrada> {
  return leer(formaDeLosDatosParaCargar, crudo ?? {});
}
export function entradaDeLasFacturasParaUnaNota(
  crudo: unknown,
): Resultado<EntradaWebDeLasFacturasParaUnaNota, ErrorDeEntrada> {
  return leer(formaDeLasFacturasParaUnaNota, crudo ?? {});
}
export function entradaDelTopeDelComprobante(
  crudo: unknown,
): Resultado<EntradaWebDelTopeDelComprobante, ErrorDeEntrada> {
  return leer(formaDelTope, crudo);
}
export function entradaDeBuscarClientes(
  crudo: unknown,
): Resultado<Readonly<{ texto: string }>, ErrorDeEntrada> {
  return leer(formaDeBuscarClientes, crudo);
}
export function entradaDeLosTickets(crudo: unknown): Resultado<
  Readonly<{
    clienteId: string;
    sucursalElegida?: string | undefined;
    fecha: string;
    exceptoComprobanteId?: string | undefined;
  }>,
  ErrorDeEntrada
> {
  return leer(formaDeLosTickets, crudo);
}
export function entradaDeCargarComprobante(
  crudo: unknown,
): Resultado<EntradaWebDeCargarComprobante, ErrorDeEntrada> {
  return leer(formaDeCargarComprobante, crudo);
}
export function entradaDeAnularComprobante(
  crudo: unknown,
): Resultado<EntradaWebDeAnularComprobante, ErrorDeEntrada> {
  return leer(formaDeAnularComprobante, crudo);
}
export function entradaDeCorregirComprobante(
  crudo: unknown,
): Resultado<EntradaWebDeCorregirComprobante, ErrorDeEntrada> {
  return leer(formaDeCorregirComprobante, crudo);
}

/** CVC-3, el selector de cobros. La sucursal la liga la página y la consulta la verifica contra el alcance; `buscar` es lo que la persona escribe (número de ticket o importe). */
export type EntradaWebDeCobrosParaVincular = Readonly<{
  sucursalId: string;
  tipo?: "TICKET" | "INGRESO_DE_DINERO" | undefined;
  desde?: string | undefined;
  hasta?: string | undefined;
  buscar?: string | undefined;
  despuesDe?: Readonly<{ registradoEn: string; id: string }> | undefined;
}>;
export type EntradaWebDeVincularCobros = Readonly<{
  comprobanteId: string;
  cobros: readonly Readonly<{ cobroId: string; importeCubierto: string }>[];
}>;
export type EntradaWebDeDesvincularCobro = Readonly<{
  comprobanteId: string;
  cobroId: string;
  motivo: string;
}>;

const formaDeCobrosParaVincular = z.strictObject({
  sucursalId: identificador,
  tipo: z.enum(["TICKET", "INGRESO_DE_DINERO"]).optional(),
  desde: fechaDeFiltro.optional(),
  hasta: fechaDeFiltro.optional(),
  buscar: texto.optional(),
  despuesDe: z.strictObject({ registradoEn: z.iso.datetime(), id: identificador }).optional(),
});
const formaDeVincularCobros = z.strictObject({ comprobanteId: identificador, cobros: losCobros });
const formaDeDesvincularCobro = z.strictObject({
  comprobanteId: identificador,
  cobroId: identificador,
  motivo: texto,
});

export function entradaDeCobrosParaVincular(
  crudo: unknown,
): Resultado<EntradaWebDeCobrosParaVincular, ErrorDeEntrada> {
  return leer(formaDeCobrosParaVincular, crudo);
}
export function entradaDeVincularCobros(
  crudo: unknown,
): Resultado<EntradaWebDeVincularCobros, ErrorDeEntrada> {
  return leer(formaDeVincularCobros, crudo);
}
export function entradaDeDesvincularCobro(
  crudo: unknown,
): Resultado<EntradaWebDeDesvincularCobro, ErrorDeEntrada> {
  return leer(formaDeDesvincularCobro, crudo);
}
