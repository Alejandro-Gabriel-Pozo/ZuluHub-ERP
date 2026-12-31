import { exigirPerilla } from "../../../capacidades/planes/derechos";
import { INTERRUPTORES_DEL_NEGOCIO } from "../../../capacidades/planes/interruptores-del-negocio";
import type { RepositorioDeInterruptores } from "../../empresas/publico";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { LecturaDeDerechosDeUso } from "../../../puertos/derechos-de-uso";
import type { EstadoDeTicket } from "../dominio/estados";
import {
  estaSaldado,
  saldadaQueSeFactura,
  type SaldadoDelTicket,
  type SaldadoDeVentas,
} from "./saldado-del-ticket";

/** De dónde salen el tope del plan y lo que el negocio encendió o apagó. */
export type LecturaDeLaOpcion = Readonly<{
  derechos: Pick<LecturaDeDerechosDeUso, "deLaEmpresa">;
  interruptoresDeEmpresa: Pick<RepositorioDeInterruptores, "ultimo">;
}>;

/**
 * Qué estados de ticket se pueden facturar (R-05, decisión del dueño del 14/11/2026): un ticket COBRADO siempre; uno EMITIDO (sin cobrar) solo si la empresa
 * enciende la perilla `facturar_antes_de_cobrar`. Un ticket ANULADO o de CORTESÍA nunca (invariante: también lo impide el disparador `documento_validar_alta`
 * de la base). Es la ÚNICA regla: la emisión, la ficha y la lista de pendientes la usan. Previene: que una pantalla ofrezca lo que la emisión rechaza.
 */
export function estadosFacturables(antesDeCobrar: boolean): readonly EstadoDeTicket[] {
  return antesDeCobrar ? ["EMITIDO", "COBRADO"] : ["COBRADO"];
}

/**
 * Además (dueño, 26/12/2026): una venta a cuenta que sigue EMITIDO pero está saldada con plata o por compensación se factura aunque la perilla esté apagada
 * (`saldado-del-ticket.ts`).
 */
export function ticketSeFactura(
  estado: EstadoDeTicket,
  antesDeCobrar: boolean,
  saldado: SaldadoDelTicket | undefined,
): boolean {
  if (estadosFacturables(antesDeCobrar).includes(estado)) return true;
  return estado === "EMITIDO" && saldadaQueSeFactura(saldado);
}

/**
 * ¿La empresa puede facturar un ticket sin cobrar? (R-05): el plan y los ajustes incluyen `facturar_antes_de_cobrar` (el tope) Y el negocio no la apagó en «Configuración» (DEC-FIS-097; sin fila
 * vale encendida). Se lee en la transacción en curso y sin caché: apagarla rige en la acción siguiente. Es la ÚNICA lectura en ventas: la emisión, la ficha del ticket, `ticketParaFacturar`, los
 * pendientes y el control del cierre deciden con ella. Falla cerrado: si el plan no la incluye, es `false`.
 */
export async function facturarAntesDeCobrarEncendida(
  tx: LecturaDeLaOpcion,
  contexto: ContextoOperativo,
): Promise<boolean> {
  const derechos = await tx.derechos.deLaEmpresa(contexto);
  const incluida = exigirPerilla(derechos, "facturar_antes_de_cobrar", {
    empresaId: contexto.empresaId,
  }).ok;
  if (!incluida) return false;
  const ultimo = await tx.interruptoresDeEmpresa.ultimo(
    contexto.empresaId,
    "facturar_antes_de_cobrar",
  );
  return ultimo?.encendido ?? INTERRUPTORES_DEL_NEGOCIO.facturar_antes_de_cobrar.porDefecto;
}

/** Venta a cuenta cerrada que todavía debe algo (A-78, cita 3): tiene su cargo vigente en la cuenta del cliente y quedó pendiente. */
export function ventaACuentaImpaga(
  estado: EstadoDeTicket,
  saldado: SaldadoDelTicket | undefined,
): boolean {
  return estado === "EMITIDO" && saldado !== undefined && !estaSaldado(saldado);
}

/** `CON_PERMISO_PROPIO`: la venta a cuenta impaga, que además de facturar pide `comprobantes.emitir_ventas_impagas`, con la perilla o sin ella. */
export type Facturabilidad = "NO" | "SI" | "CON_PERMISO_PROPIO";

/**
 * ¿Este ticket se factura AHORA? La pregunta completa (perilla y, si sigue EMITIDO, el saldado del libro), en la transacción en curso. Con `"bloquear"`
 * (la emisión) el cargo de la cuenta queda tomado: anular su pago o su compensación no puede colarse entre la pregunta y el comprobante.
 */
export async function facturabilidadAhora(
  tx: LecturaDeLaOpcion & Readonly<{ saldadoDeVentas: SaldadoDeVentas }>,
  contexto: ContextoOperativo,
  ticket: Readonly<{ id: string; estado: EstadoDeTicket; cargadoAEstadiaId: string | null }>,
  bloquear?: "bloquear",
): Promise<Facturabilidad> {
  // Cargado a una habitación (DEC-RES-101): no se factura por separado mientras siga cargado, con la perilla o sin ella.
  if (ticket.cargadoAEstadiaId !== null) return "NO";
  const antesDeCobrar = await facturarAntesDeCobrarEncendida(tx, contexto);
  if (ticket.estado !== "EMITIDO") {
    return ticketSeFactura(ticket.estado, antesDeCobrar, undefined) ? "SI" : "NO";
  }
  const saldados = await tx.saldadoDeVentas.deLosTickets(contexto.empresaId, [ticket.id], bloquear);
  const saldado = saldados.get(ticket.id);
  if (ventaACuentaImpaga(ticket.estado, saldado)) return "CON_PERMISO_PROPIO";
  return ticketSeFactura(ticket.estado, antesDeCobrar, saldado) ? "SI" : "NO";
}
