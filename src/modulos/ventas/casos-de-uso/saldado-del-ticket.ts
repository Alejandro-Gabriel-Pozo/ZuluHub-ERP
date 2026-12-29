import { importeCero, importesIguales, type Importe } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";

/**
 * Con qué se saldó la venta cargada a la cuenta de un cliente (dueño, 26/12/2026). Lo declara ventas y lo arma la composición con el libro: ventas no
 * conoce `saldos_de_partes`. Es la ÚNICA definición de «saldada» y de cuál se factura.
 */
export type SaldadoDelTicket = Readonly<{
  pendiente: Importe;
  /** Con plata: cobranza, saldo a favor o seña aplicados. */
  cobrado: Importe;
  notaDeCredito: Importe;
  compensado: Importe;
}>;

export type SaldadoDeVentas = Readonly<{
  /**
   * Lo que hace falta para anticipar la anulación de una venta a cuenta: lo que las notas ya cancelaron (`asignado`), lo que anular desharía (`porCancelar`: el cargo, o lo que queda por devolver si se cobró en
   * la caja, con su `cobranzaId`) y el saldo a favor de esas notas que sigue sin usar (`null` si no dejaron ninguno).
   */
  notasParaAnular(
    empresa: EmpresaId,
    ticketId: string,
    cobranzaId: string | null,
  ): Promise<Readonly<{ asignado: Importe; porCancelar: Importe; creditoSinUsar: Importe | null }>>;
  /** Por id de ticket; un ticket sin cargo vigente en la cuenta no figura. Con `"bloquear"` el cargo queda tomado hasta el fin de la transacción. */
  deLosTickets(
    empresa: EmpresaId,
    ticketIds: readonly string[],
    bloquear?: "bloquear",
  ): Promise<ReadonlyMap<string, SaldadoDelTicket>>;
}>;

const hay = (importe: Importe): boolean => !importesIguales(importe, importeCero(ARS));

export function estaSaldado(s: SaldadoDelTicket | undefined): s is SaldadoDelTicket {
  return s !== undefined && !hay(s.pendiente);
}

/** Saldada y con algo de plata o compensación: se factura. Saldada solo con nota de crédito, o sin forma conocida, no. */
export function saldadaQueSeFactura(s: SaldadoDelTicket | undefined): boolean {
  return estaSaldado(s) && (hay(s.cobrado) || hay(s.compensado));
}

/** Saldada SOLO con nota de crédito: la que no se factura (dueño, 26/12/2026). */
export function saldadaSoloConNotaDeCredito(s: SaldadoDelTicket): boolean {
  return estaSaldado(s) && hay(s.notaDeCredito) && !hay(s.cobrado) && !hay(s.compensado);
}
