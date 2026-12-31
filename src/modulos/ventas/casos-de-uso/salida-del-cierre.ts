import type { ImporteJson } from "../../../primitivas/dinero/importe";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import type { EstadoDeTicket } from "../dominio/estados";
import type { EjemplarId, TicketId } from "../dominio/identificadores";
import { numeroDeCorreccion } from "../dominio/rotulo";
import type { Ticket } from "../persistencia/repositorio-de-tickets";
import type { TxDeVentas } from "./contrato";

/** Lo que recibe y lo que devuelve el cierre de una cuenta (`cerrarCuentaEnTx`). */

export type EntradaDeCerrarCuenta = Readonly<{
  cuentaId: string;
  /** Lo manda la pantalla: es el id del ejemplar ORIGINAL del ticket (idempotencia). */
  ejemplarId: string;
  confirmaciones?: readonly string[] | undefined;
  /**
   * El cliente al que se le carga la venta (R2 mínimo): una parte activa de la empresa con rol de cliente. Es un dato informativo del ticket: este caso de uso no crea
   * deuda, asiento ni cobro (el cargo al libro es de la cuenta corriente). Sin él, el cierre es exactamente el de siempre. Si la cuenta ya estaba cerrada, se devuelve su ticket
   * tal como quedó (con el cliente del que ganó) y este dato se ignora.
   */
  clienteId?: string | undefined;
  /**
   * La estadía a cuya habitación se carga la venta (DEC-RES-101), sin cliente y con `totalEsperado` obligatorio. El ticket queda `EMITIDO` sin caja y su total entra en la cuenta de la estadía,
   * todo en la misma transacción. Exige el puerto `cuentaDeEstadia`; el permiso `estadias.cargar_consumo` lo mira quien llama.
   */
  estadiaId?: string | undefined;
  /**
   * El total que vio quien cierra (CC-5, B1a-2): OBLIGATORIO con `clienteId` (sin él, `ENTRADA_INVALIDA` y no se escribe nada) y sin efecto sin cliente. Si el total de la cuenta AHORA es otro (alguien agregó o
   * quitó algo mientras se elegía el cliente), no se cierra ni se carga nada (`TOTAL_CAMBIO` con el total actual): lo que se carga a la cuenta del cliente es lo que la persona vio. Un cierre que ya se había
   * hecho se devuelve igual (la idempotencia va primero), aunque este total ya sea viejo.
   */
  totalEsperado?: Readonly<{ moneda: string; monto: string }> | undefined;
  /**
   * CC-2: con `clienteId`, el motivo con el que quien cierra aprueba que la venta pase el límite de crédito del cliente. Solo cuenta si la venta lo supera Y quien cierra tiene
   * `cuenta_corriente.aprobar_exceso` (lo decide el servidor): si no, el cierre no se hace. Sin cliente se ignora.
   */
  aprobacionDelExceso?: Readonly<{ motivo: string }> | undefined;
  /** Cuánto se pasaba del límite en lo que se vio y confirmó (A-112 p.26). */
  excesoConfirmado?: Readonly<{ moneda: string; monto: string }> | undefined;
}>;

export type SalidaDeCerrarCuenta = Readonly<{
  ticketId: TicketId;
  ejemplarId: EjemplarId;
  numero: number;
  numeroDeCorreccion: number;
  estado: EstadoDeTicket;
  fechaNegocio: FechaCivil;
  total: ImporteJson;
  yaEstabaCerrada: boolean;
  /** El cliente cargado al ticket; la clave falta si el ticket no tiene cliente. */
  clienteId?: string;
}>;

/** La salida de un ticket que ya existía (repetición): el original, con el rótulo y el estado de hoy. */
export async function salidaDelTicketExistente(
  tx: TxDeVentas,
  empresa: Parameters<TxDeVentas["tickets"]["ejemplarDeNumero"]>[0],
  ticket: Ticket,
): Promise<SalidaDeCerrarCuenta> {
  const original = await tx.tickets.ejemplarDeNumero(empresa, ticket.id, 1);
  if (original === null) throw new Error("el ticket cerrado no tiene su ejemplar original");
  return {
    ticketId: ticket.id,
    ejemplarId: original.id,
    numero: ticket.numero,
    numeroDeCorreccion: numeroDeCorreccion(ticket.ejemplarVigente),
    estado: ticket.estado,
    fechaNegocio: ticket.fechaNegocio,
    total: { moneda: "ARS", monto: ticket.total },
    yaEstabaCerrada: true,
    ...(ticket.cargadoAParteId === null ? {} : { clienteId: ticket.cargadoAParteId }),
  };
}
