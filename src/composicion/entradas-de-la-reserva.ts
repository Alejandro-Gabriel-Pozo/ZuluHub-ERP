import { z } from "zod";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { identificador, leer, texto } from "./entradas-de-facturacion";

/**
 * La entrada de las acciones de la pantalla «Reserva» (Reservas; maqueta v1, DEC-RES-046): de lo que manda la página a lo que aceptan `registrarEntrada`, `registrarSalida`, `marcarNoShow` y
 * `cancelarEstadia`. Pura: sin base ni servidor.
 *
 * Lista de permitidos: solo se leen las claves que declara el esquema (la empresa, la persona y la sucursal no se pueden mandar: las fija el servidor). Esta capa dice si el dato tiene la FORMA
 * pedida (un id, un texto de largo acotado); si el motivo es válido (obligatorio, de 1 a 200 caracteres, con una letra) lo decide el caso de uso dentro de la transacción.
 * Chequeo: `entradas-de-la-reserva.test.ts`.
 */

type Pedido<T> = Resultado<T, "PEDIDO_INVALIDO">;

const FORMA_DE_UNA_ESTADIA = z.object({ estadiaId: identificador });
const FORMA_DE_VINCULAR = z.object({ reservaId: identificador, parteId: identificador });
const FORMA_DE_CANCELAR = z.object({ estadiaId: identificador, motivo: texto });

export type PedidoDeUnaEstadia = Readonly<{ estadiaId: string }>;
export type PedidoDeCancelarUnaEstadia = Readonly<{ estadiaId: string; motivo: string }>;

export type PedidoDeVincularLaReserva = Readonly<{ reservaId: string; parteId: string }>;

export function leerElPedidoDeVincularLaReserva(crudo: unknown): Pedido<PedidoDeVincularLaReserva> {
  const forma = leer(FORMA_DE_VINCULAR, crudo);
  return forma.ok
    ? ok({ reservaId: forma.valor.reservaId, parteId: forma.valor.parteId })
    : err("PEDIDO_INVALIDO");
}

export function leerElPedidoDeUnaEstadia(crudo: unknown): Pedido<PedidoDeUnaEstadia> {
  const forma = leer(FORMA_DE_UNA_ESTADIA, crudo);
  return forma.ok ? ok({ estadiaId: forma.valor.estadiaId }) : err("PEDIDO_INVALIDO");
}

export function leerElPedidoDeCancelarUnaEstadia(
  crudo: unknown,
): Pedido<PedidoDeCancelarUnaEstadia> {
  const forma = leer(FORMA_DE_CANCELAR, crudo);
  return forma.ok
    ? ok({ estadiaId: forma.valor.estadiaId, motivo: forma.valor.motivo })
    : err("PEDIDO_INVALIDO");
}
