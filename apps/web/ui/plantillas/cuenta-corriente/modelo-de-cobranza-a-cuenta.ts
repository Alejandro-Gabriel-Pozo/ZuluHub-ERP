import {
  importeATexto,
  importeCero,
  importeDesdeTexto,
  sumar,
} from "../../../../../src/primitivas/dinero/importe";
import { ARS } from "../../../../../src/primitivas/dinero/moneda";
import { formatearFecha, formatearImporte } from "../../patrones/formato-fiscal";
import {
  datosParaEnviar,
  esImporteValido,
  estadoDelCobro,
  medioInicial,
  nombreDelMedio,
  pagoAdicional,
  pagoNuevo,
  type EstadoDelCobro,
  type MedioParaCobrar,
  type OpcionesParaCobrar,
  type PagoEnEdicion,
} from "../cobrar/modelo-de-cobro";
import { SIN_DATO } from "./modelo-de-cuenta-corriente";
import { entraEnLaCaja, opcionDeCaja, valorDelTicket } from "./textos-de-cobrar-a-cuenta";
import type { TextosDeCobranzaACuenta } from "./textos-de-cobranza-a-cuenta";

/**
 * El modelo de vista de «Cobrar a cuenta» (T1b-2a; maqueta T1b-2 «Cobrar a cuenta»): las filas de cobro (uno o varios medios, cada uno con su importe), las cajas que se ofrecen, el total, el pedido
 * que sale y las filas del reparto. Puro: sin React ni servidor. El REPARTO no se calcula acá: lo trae el servidor (`previsualizarCobranzaACuenta`, la misma regla que el cobro) y esta capa solo le
 * pone el nombre de cada deuda. Ningún importe se suma con `number`: texto decimal y enteros exactos (`primitivas/dinero`). Lo que se apaga es una ayuda: el servidor vuelve a decidir todo.
 */

type Importe = Readonly<{ moneda: string; monto: string }>;

export type DeudaAbierta = Readonly<{
  cargoId: string;
  fecha: string;
  venceEl: string | null;
  vencida: boolean;
  pendiente: Importe;
  ticket: Readonly<{
    numero: number;
    canal: "SALON" | "MOSTRADOR";
    sucursal: string | null;
  }> | null;
}>;

export type HojaDeCobranzaACuenta = Readonly<{
  cliente: Readonly<{ id: string; nombre: string | null }>;
  saldo: Importe;
  saldoAFavor: Importe;
  disponible: Importe;
  deudas: readonly DeudaAbierta[];
  sucursal: string | null;
  cajas: readonly Readonly<{
    cajaId: string;
    nombre: string;
    estado: "SIN_SESION" | "ABIERTA" | "EN_CIERRE";
    sesionId: string | null;
    fechaDeNegocio: string | null;
    jornadaVencida: boolean;
  }>[];
  jornadaActual: Readonly<{
    fechaDeNegocio: string;
    estado: "ABIERTA" | "EN_AUDITORIA" | "CERRADA";
  }>;
  opciones: OpcionesParaCobrar | null;
}>;

export type VistaPreviaDelReparto = Readonly<{
  imputaciones: readonly Readonly<{ cargoId: string; pendiente: Importe; seImputa: Importe }>[];
  imputado: Importe;
  aFavor: Importe;
}>;

export type CobranzaRegistrada = Readonly<{
  ingresoId: string;
  total: Importe;
  imputado: Importe;
  deudasImputadas: number;
  aFavor: Importe;
  saldoDelCliente: Importe | null;
  yaExistia: boolean;
}>;

export type CajaParaElegir = Readonly<{ cajaId: string; etiqueta: string; fechaDeNegocio: string }>;

/** Las cajas donde se puede cobrar: sesión abierta HOY con la jornada abierta. Nace cerrado: sin una caja que cumpla todo, la lista es vacía (el servidor rechazaría igual). */
export function cajasParaElegir(hoja: HojaDeCobranzaACuenta): readonly CajaParaElegir[] {
  if (hoja.jornadaActual.estado !== "ABIERTA") return [];
  const sucursal = hoja.sucursal ?? SIN_DATO;
  return hoja.cajas.flatMap((c) =>
    c.estado === "ABIERTA" && !c.jornadaVencida && c.fechaDeNegocio !== null
      ? [
          {
            cajaId: c.cajaId,
            etiqueta: opcionDeCaja(c.nombre, sucursal),
            fechaDeNegocio: c.fechaDeNegocio,
          },
        ]
      : [],
  );
}

/** La caja que arranca elegida: la única que se ofrece; con varias, ninguna (que elija quien cobra). */
export const cajaInicial = (cajas: readonly CajaParaElegir[]): string =>
  cajas.length === 1 ? (cajas[0] as CajaParaElegir).cajaId : "";

/** «Este cobro entra en la caja del 14/12/2026.»; vacío sin caja elegida. */
export function lineaDeLaCaja(cajas: readonly CajaParaElegir[], cajaId: string): string {
  const caja = cajas.find((c) => c.cajaId === cajaId);
  return caja === undefined ? "" : entraEnLaCaja(formatearFecha(caja.fechaDeNegocio));
}

/** La primera fila: el medio inicial (el efectivo si hay) sin importe; `null` si el servidor no ofrece ningún medio. */
export function pagoInicial(hoja: HojaDeCobranzaACuenta, clave: string): PagoEnEdicion | null {
  const medio = hoja.opciones === null ? null : medioInicial(hoja.opciones.medios);
  return medio === null ? null : pagoNuevo(clave, medio.id, "");
}

/** La fila de «Agregar otro medio»: el primer medio todavía sin usar, sin importe. */
export const otroPago = (
  clave: string,
  medios: readonly MedioParaCobrar[],
  pagos: readonly PagoEnEdicion[],
): PagoEnEdicion | null => pagoAdicional(clave, medios, pagos, null);

/** Lo que el cliente entrega: la suma de los importes, en texto decimal canónico; `null` si alguna fila no tiene un importe válido (no hay total que mostrar ni que repartir). */
export function totalDeLosPagos(pagos: readonly PagoEnEdicion[]): string | null {
  if (pagos.length === 0 || !pagos.every((p) => esImporteValido(p.importe))) return null;
  let total = importeCero(ARS);
  for (const p of pagos) total = sumar(total, importeDesdeTexto(ARS, p.importe));
  return importeATexto(total);
}

/**
 * El estado de las filas (importes y datos del medio bien escritos) con la cuenta del mostrador: el «total» es lo que suman las filas, así que nunca falta ni sobra; solo cuenta si cada fila es válida.
 * Sin total (alguna fila sin importe válido) la cuenta se hace igual sobre cero para marcar la fila mal escrita.
 */
export function estadoDeLasFilas(
  pagos: readonly PagoEnEdicion[],
  medios: readonly MedioParaCobrar[],
): EstadoDelCobro {
  const total = totalDeLosPagos(pagos);
  return estadoDelCobro({ moneda: ARS, monto: total ?? "0.00" }, pagos, medios);
}

/** ¿Se puede cobrar? Permiso, una caja de las ofrecidas, al menos una fila y todas válidas. Ayuda para apagar el botón: el servidor decide. */
export function sePuedeCobrar(entrada: {
  hoja: HojaDeCobranzaACuenta;
  puedeCobrar: boolean;
  cajaId: string;
  pagos: readonly PagoEnEdicion[];
}): boolean {
  const { hoja, puedeCobrar, cajaId, pagos } = entrada;
  if (!puedeCobrar || hoja.opciones === null || pagos.length === 0) return false;
  if (!cajasParaElegir(hoja).some((c) => c.cajaId === cajaId)) return false;
  return totalDeLosPagos(pagos) !== null && estadoDeLasFilas(pagos, hoja.opciones.medios).listo;
}

/**
 * El pedido para el servidor (la forma de `entradas-de-cobranza-a-cuenta.ts`): la clave del intento, el cliente, la caja y un cobro por fila con su monto (la moneda la pone el servidor) y solo los
 * datos que el medio admite y se escribieron. A diferencia del mostrador no hay vuelto: lo que se escribe es lo que entra. `null` si alguna fila tiene un medio que el servidor no ofreció o un
 * importe inválido: nunca un pedido a medias.
 */
export function pedidoDeCobranzaACuenta(entrada: {
  clave: string;
  hoja: HojaDeCobranzaACuenta;
  cajaId: string;
  pagos: readonly PagoEnEdicion[];
}): Readonly<Record<string, unknown>> | null {
  const { clave, hoja, cajaId, pagos } = entrada;
  const medios = hoja.opciones?.medios ?? [];
  const cobros: Record<string, unknown>[] = [];
  for (const pago of pagos) {
    const medio = medios.find((m) => m.id === pago.medioId);
    if (medio === undefined || !esImporteValido(pago.importe)) return null;
    cobros.push({
      medioDePagoId: pago.medioId,
      cuentaDeCobroId: pago.cuentaId === "" ? null : pago.cuentaId,
      monto: pago.importe,
      ...datosParaEnviar(pago, medio),
    });
  }
  if (cobros.length === 0) return null;
  return { claveIdempotencia: clave, clienteId: hoja.cliente.id, cajaId, cobros };
}

export type FilaDelReparto = Readonly<{
  cargoId: string;
  movimiento: string;
  venceEl: string;
  pendiente: string;
  seImputa: string;
}>;

/** El nombre de una deuda: «1041 · Salón · 02/12/2026» si viene de un ticket; si no, su fecha. */
function nombreDeLaDeuda(deuda: DeudaAbierta | undefined, textos: TextosDeCobranzaACuenta): string {
  if (deuda === undefined) return SIN_DATO;
  if (deuda.ticket === null) return formatearFecha(deuda.fecha);
  return valorDelTicket(
    String(deuda.ticket.numero),
    deuda.ticket.canal === "SALON" ? textos.salon : textos.mostrador,
    formatearFecha(deuda.fecha),
  );
}

/** Las filas de «Cómo se reparte» tal como las devolvió el servidor, con el nombre de cada deuda de la hoja. */
export function filasDelReparto(
  hoja: HojaDeCobranzaACuenta,
  vista: VistaPreviaDelReparto,
  textos: TextosDeCobranzaACuenta,
): readonly FilaDelReparto[] {
  const deudas = new Map(hoja.deudas.map((d) => [d.cargoId, d]));
  return vista.imputaciones.map((i) => {
    const deuda = deudas.get(i.cargoId);
    return {
      cargoId: i.cargoId,
      movimiento: nombreDeLaDeuda(deuda, textos),
      venceEl: deuda?.venceEl == null ? SIN_DATO : formatearFecha(deuda.venceEl),
      pendiente: formatearImporte(i.pendiente.monto),
      seImputa: formatearImporte(i.seImputa.monto),
    };
  });
}

/** Las líneas del recibo: una por fila cobrada, «Efectivo · $ 1.500,00» (el medio con su nombre y, si tiene, la cuenta). */
export function lineasDelRecibo(
  pagos: readonly PagoEnEdicion[],
  medios: readonly MedioParaCobrar[],
): readonly Readonly<{ clave: string; medio: string; importe: string }>[] {
  return pagos.map((p) => {
    const medio = medios.find((m) => m.id === p.medioId);
    const cuenta = medio?.cuentas.find((c) => c.id === p.cuentaId);
    const nombre = medio === undefined ? SIN_DATO : nombreDelMedio(medio);
    return {
      clave: p.clave,
      medio: cuenta === undefined ? nombre : `${nombre} · ${cuenta.nombre}`,
      importe: formatearImporte(p.importe),
    };
  });
}
