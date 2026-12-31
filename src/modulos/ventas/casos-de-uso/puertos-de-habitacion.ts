import type { ContextoOperativo } from "../../../contexto/contexto";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import type { Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";

/**
 * El puerto que ventas declara para cargar una venta a la habitación de un huésped (DEC-RES-101): tipos PROPIOS, nada importado de `reservas`. Lo implementa la composición, que llama a
 * `reservas` con la MISMA `tx`: el ticket y el cargo en la cuenta de la estadía son todo o nada. Es OPCIONAL: sin él no se carga nada (`CARGO_A_HABITACION_NO_DISPONIBLE`).
 * Orden de bloqueo: el ticket primero, después la cuenta de la estadía y al final la estadía.
 */
export type ErrorDelCargoALaHabitacion =
  | "ESTADIA_NO_ENCONTRADA"
  /** La estadía no tiene el huésped en la casa (todavía no entró o ya registró la salida). */
  | "ESTADIA_NO_EN_CASA"
  /** Apagado, o la cuenta no puede ser del huésped (sin ficha, agencia o empresa): el texto es el mismo. */
  | "ESTADIA_SIN_CONSUMOS"
  | "CARGO_A_HABITACION_RECHAZADO"
  /** Al anular: el consumo ya está en una factura de la estadía vigente; primero la nota de crédito. */
  | "CONSUMO_FACTURADO";

export interface CuentaDeEstadiaDeVentas<Tx> {
  /** Toma la cuenta y la estadía y comprueba que se pueda cargar; abre la cuenta si no existe. No escribe nada del ticket. */
  prepararEnTx(
    tx: Tx,
    contexto: ContextoOperativo,
    persona: PersonaId,
    entrada: Readonly<{ estadiaId: string; sucursalId: string }>,
  ): Promise<
    Resultado<Readonly<{ cuentaId: string }>, ErrorDelCargoALaHabitacion | ErrorDePersistencia>
  >;
  cargarEnTx(
    tx: Tx,
    contexto: ContextoOperativo,
    persona: PersonaId,
    entrada: Readonly<{
      estadiaId: string;
      sucursalId: string;
      cuentaId: string;
      ticketId: string;
      /** Texto decimal en pesos: el total del ticket. */
      total: string;
    }>,
  ): Promise<Resultado<null, ErrorDelCargoALaHabitacion | ErrorDePersistencia>>;
  /** El inverso del cargo al anular el ticket (solo con el huésped en la casa). */
  anularEnTx(
    tx: Tx,
    contexto: ContextoOperativo,
    persona: PersonaId,
    entrada: Readonly<{ estadiaId: string; ticketId: string }>,
  ): Promise<Resultado<null, ErrorDelCargoALaHabitacion | ErrorDePersistencia>>;
}

/** Lo que el papel del ticket necesita saber de la habitación a la que se cargó (lectura). Lo implementa la composición con `reservas`. */
export interface HabitacionDelTicket<Tx> {
  datosEnTx(
    tx: Tx,
    contexto: ContextoOperativo,
    estadiaId: string,
  ): Promise<Readonly<{ habitacion: string; titular: string }> | null>;
}
