import type { ContextoOperativo } from "../../../contexto/contexto";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import type { Resultado } from "../../../primitivas/resultado/resultado";

/**
 * LA AUTORIZACIÓN PUNTUAL (dueño, 25/12/2026, plan B): otra persona, con su PIN, autoriza UNA operación concreta desde el dispositivo de quien la hace.
 * Este archivo es solo la FIRMA, para que quien la consume (anular con la cuenta mostrada; cerrar sin cobrar) pueda escribirse antes que la
 * implementación. Hay UNA sola: ningún módulo hace la suya.
 *
 * Contrato que la implementación tiene que cumplir:
 *  - `otorgar` corre en su PROPIA transacción (un PIN equivocado queda contado aunque la operación no se haga).
 *  - `consumirEnTx` corre DENTRO de la transacción de la operación: si la operación falla, la autorización no se gasta.
 *  - Un solo uso y vence a los 2 minutos. Nadie autoriza lo propio.
 *  - Sirve solo para la operación que se autorizó: mismo tipo, sucursal, objeto y huella.
 *  - Repetir la operación (doble toque, reintento) devuelve lo ya hecho SIN consumir: quien consume busca su repetición ANTES.
 *  - Dos operaciones a la vez con la misma autorización: una gana y la otra recibe `AUTORIZACION_USADA`.
 */

/** Lista CERRADA: cada tipo tiene fijo el permiso que se le exige al autorizador (lo define la implementación). */
export type TipoDeOperacionAutorizable = "cuenta.cerrar_sin_cobrar" | "comanda.anular_item_enviado";

export type OperacionAutorizada = Readonly<{
  tipo: TipoDeOperacionAutorizable;
  sucursalId: string;
  /** La cuenta, o la línea, sobre la que se opera. */
  objetoId: string;
  /** Lo que se autorizó, calculado por el SERVIDOR (importes como texto decimal). Si cambia, la autorización no sirve. */
  huella: Readonly<Record<string, string>>;
}>;

export type PedidoDeAutorizacion = Readonly<{
  autorizadorId: PersonaId;
  /** El PIN escrito. No se guarda, no se audita y no viaja a ningún registro. */
  clave: string;
  operacion: OperacionAutorizada;
  claveDeIdempotencia: string;
}>;

export type ErrorAlOtorgar =
  | Readonly<{ error: "CLAVE_INCORRECTA" }>
  | Readonly<{ error: "DEMASIADOS_INTENTOS"; minutos: number }>
  | Readonly<{ error: "SIN_PERMISO" }>
  | Readonly<{ error: "AUTORIZACION_PROPIA" }>;

export type ErrorAlConsumir =
  "AUTORIZACION_INVALIDA" | "AUTORIZACION_VENCIDA" | "AUTORIZACION_USADA";

export type AutorizacionOtorgada = Readonly<{ autorizacionId: string; venceEn: Date }>;
export type AutorizacionConsumida = Readonly<{ autorizadaPor: PersonaId; autorizadaEn: Date }>;

export type AutorizacionPuntual<Tx = never> = Readonly<{
  otorgar(
    contexto: ContextoOperativo,
    pedido: PedidoDeAutorizacion,
  ): Promise<Resultado<AutorizacionOtorgada, ErrorAlOtorgar>>;
  consumirEnTx(
    tx: Tx,
    contexto: ContextoOperativo,
    pedido: Readonly<{ autorizacionId: string; operacion: OperacionAutorizada }>,
  ): Promise<Resultado<AutorizacionConsumida, ErrorAlConsumir>>;
}>;
