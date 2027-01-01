import { importeDesdeTexto } from "../../../../../src/primitivas/dinero/importe";
import { ARS } from "../../../../../src/primitivas/dinero/moneda";
import { esImporteValido } from "../cobrar/modelo-de-cobro";
import { formatearFecha, formatearImporte } from "../../patrones/formato-fiscal";
import { nombreDelRenglon, type CargoDeLaHoja } from "./modelo-de-compensar";
import { SIN_DATO } from "./modelo-de-cuenta-corriente";
import { valorDelTicket } from "./textos-de-cobrar-a-cuenta";
import type { TextosDeSaldoAFavor } from "./textos-de-saldo-a-favor";

/**
 * El modelo de vista de «Aplicar saldo a favor» (T1b-2b; maqueta T1b-2, B): qué deudas se ofrecen, si se puede aplicar, qué pedido sale y cómo se nombra cada aplicación vigente. Puro: sin React ni
 * servidor. Qué saldo a favor se aplica lo elige quien cobra; cuánto se deshace lo decide el servidor (no viaja). Lo que se apaga es una ayuda: el servidor vuelve a decidir permisos, topes y cliente.
 */

type Importe = Readonly<{ moneda: string; monto: string }>;
type Ticket = Readonly<{ numero: number; canal: "SALON" | "MOSTRADOR"; sucursal: string | null }>;

export type HojaDeSaldoAFavor = Readonly<{
  cliente: Readonly<{ id: string; nombre: string | null }>;
  saldoAFavor: Importe;
  /** Los saldos a favor abiertos del cliente, el más antiguo primero: quien cobra elige a mano cuál usar (DEC-CCL-017). */
  creditos: readonly Readonly<{ creditoId: string; fecha: string; pendiente: Importe }>[];
  deudas: readonly Readonly<{
    cargoId: string;
    fecha: string;
    venceEl: string | null;
    vencida: boolean;
    pendiente: Importe;
    ticket: Ticket | null;
  }>[];
  aplicaciones: readonly Readonly<{
    creditoId: string;
    cargoId: string;
    importe: Importe;
    deuda: Readonly<{ fecha: string; ticket: Ticket | null }> | null;
  }>[];
  /** Las señas aplicadas a facturas (vacío sin `cuenta_corriente.ver`). */
  senas?: readonly SenaAplicada[];
}>;

export type SenaAplicada = Readonly<{
  senaId: string;
  cargoId: string;
  importe: Importe;
  fecha: string;
  factura: CargoDeLaHoja["documento"];
  conNotaDeCredito: boolean;
}>;

/** El nombre de una deuda: «1102 · Salón · 12/12/2026» si viene de un ticket; si no, su fecha; «—» si no se sabe. */
export function nombreDeLaDeuda(
  deuda: Readonly<{ fecha: string; ticket: Ticket | null }> | null,
  textos: TextosDeSaldoAFavor,
): string {
  if (deuda === null) return SIN_DATO;
  if (deuda.ticket === null) return formatearFecha(deuda.fecha);
  return valorDelTicket(
    String(deuda.ticket.numero),
    deuda.ticket.canal === "SALON" ? textos.salon : textos.mostrador,
    formatearFecha(deuda.fecha),
  );
}

/** Las deudas que se ofrecen: cada una con su nombre y lo que le falta saldar («1102 · Salón · 12/12/2026 · $ 800,00», como la maqueta). */
export function deudasParaElegir(
  hoja: HojaDeSaldoAFavor,
  textos: TextosDeSaldoAFavor,
): readonly Readonly<{ valor: string; etiqueta: string }>[] {
  return hoja.deudas.map((d) => ({
    valor: d.cargoId,
    etiqueta: `${nombreDeLaDeuda(d, textos)} · ${formatearImporte(d.pendiente.monto)}`,
  }));
}

/** Los saldos a favor que se ofrecen: cada uno con su fecha y lo que le queda («12/12/2026 · $ 500,00»). Nunca queda uno elegido de antemano: se elige a mano. */
export function creditosParaElegir(
  hoja: HojaDeSaldoAFavor,
): readonly Readonly<{ valor: string; etiqueta: string }>[] {
  return hoja.creditos.map((c) => ({
    valor: c.creditoId,
    etiqueta: `${formatearFecha(c.fecha)} · ${formatearImporte(c.pendiente.monto)}`,
  }));
}

/**
 * Si el importe escrito pasa lo que queda del saldo a favor elegido o lo que falta de la deuda elegida, cuál y cuánto es ese tope; `null` si entra (o todavía no se puede saber). Con exactos, nunca
 * con punto flotante. Es una ayuda: el servidor vuelve a rechazarlo.
 */
export function topeSuperado(
  hoja: HojaDeSaldoAFavor,
  creditoId: string,
  cargoId: string,
  importe: string,
): Readonly<{ de: "SALDO" | "DEUDA"; monto: string }> | null {
  if (!esImporteValido(importe)) return null;
  const escrito = importeDesdeTexto(ARS, importe).unidades;
  const supera = (tope: Importe | undefined) =>
    tope !== undefined && escrito > importeDesdeTexto(ARS, tope.monto).unidades;
  const credito = hoja.creditos.find((c) => c.creditoId === creditoId)?.pendiente;
  if (credito !== undefined && supera(credito)) return { de: "SALDO", monto: credito.monto };
  const deuda = hoja.deudas.find((d) => d.cargoId === cargoId)?.pendiente;
  if (deuda !== undefined && supera(deuda)) return { de: "DEUDA", monto: deuda.monto };
  return null;
}

/** ¿Se puede aplicar? Permiso, un saldo a favor y una deuda de los ofrecidos y un importe válido que no pase ningún tope. */
export function sePuedeAplicar(entrada: {
  hoja: HojaDeSaldoAFavor;
  puede: boolean;
  creditoId: string;
  cargoId: string;
  importe: string;
}): boolean {
  const { hoja, puede, creditoId, cargoId, importe } = entrada;
  return (
    puede &&
    hoja.creditos.some((c) => c.creditoId === creditoId) &&
    hoja.deudas.some((d) => d.cargoId === cargoId) &&
    esImporteValido(importe) &&
    topeSuperado(hoja, creditoId, cargoId, importe) === null
  );
}

/** El pedido de aplicar (la forma de `entradas-de-saldo-a-favor.ts`): con el saldo a favor que se eligió a mano y sin moneda. La clave la pone el envío. */
export const pedidoDeAplicar = (
  hoja: HojaDeSaldoAFavor,
  creditoId: string,
  cargoId: string,
  importe: string,
): Readonly<Record<string, unknown>> => ({
  clienteId: hoja.cliente.id,
  creditoId,
  cargoId,
  monto: importe,
});

/** El pedido de deshacer una aplicación: sin importe (deshace todo lo aplicado de ese par; lo lee el servidor). */
export const pedidoDeDeshacer = (
  hoja: HojaDeSaldoAFavor,
  aplicacion: HojaDeSaldoAFavor["aplicaciones"][number],
): Readonly<Record<string, unknown>> => ({
  clienteId: hoja.cliente.id,
  creditoId: aplicacion.creditoId,
  cargoId: aplicacion.cargoId,
});

/** «Seña · Factura A 0003-00012345 · 31/12/2026»: qué seña y de qué factura, para que dos no se confundan. La fecha es la de la seña. */
export function nombreDeLaSena(sena: SenaAplicada, textos: TextosDeSaldoAFavor): string {
  const factura = nombreDelRenglon(
    { documento: sena.factura, fechaDeNegocio: sena.fecha },
    {
      salon: textos.salon,
      mostrador: textos.mostrador,
      factura: textos.factura,
      valorDelTicket,
    },
  );
  return `${textos.sena} · ${factura}`;
}

/** El pedido de deshacer una seña: con el importe que se vio (si cambió, el servidor rechaza) y el motivo. La clave la pone quien envía. */
export const pedidoDeDeshacerSena = (
  sena: SenaAplicada,
  motivo: string,
): Readonly<Record<string, unknown>> => ({
  senaId: sena.senaId,
  cargoId: sena.cargoId,
  monto: sena.importe.monto,
  motivo,
});
