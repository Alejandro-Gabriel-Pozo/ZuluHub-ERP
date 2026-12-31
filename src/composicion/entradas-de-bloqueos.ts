import { z } from "zod";
import { err, ok } from "../primitivas/resultado/resultado";
import { identificador, texto } from "./entradas-de-facturacion";
import { conForma, FECHA, type Pedido } from "./entradas-de-reservas";

/** La entrada de la pantalla «Bloqueos» de Reservas: de lo que mandan los formularios a lo que aceptan los casos de uso. Pura: sin base ni servidor. */

const FORMA_DE_CREAR_BLOQUEO = z.object({
  claveDeCreacion: identificador,
  habitacionId: identificador,
  desde: FECHA,
  hasta: FECHA,
  motivo: texto,
  /** Los ids de las reservas que se mostraron, separados por coma. */
  // fuente-unica: ajeno — cota de forma de la frontera sobre el pedido sin interpretar; una habitación puede juntar muchas reservas en un bloqueo largo
  reservasAceptadas: z.string().max(20_000).optional(),
});
const FORMA_DE_UN_BLOQUEO = z.object({ bloqueoId: identificador });
const FORMA_DE_CAMBIAR_DE_HABITACION = z.object({
  estadiaId: identificador,
  versionEsperada: z.number().int().positive(),
  habitacionId: identificador,
});
export type PedidoDeCrearBloqueo = Readonly<{
  claveDeCreacion: string;
  habitacionId: string;
  desde: string;
  hasta: string;
  motivo: string;
  reservasAceptadas: readonly string[];
}>;
export type PedidoDeUnBloqueo = Readonly<{ bloqueoId: string }>;

export function leerElPedidoDeCrearBloqueo(crudo: unknown): Pedido<PedidoDeCrearBloqueo> {
  const forma = conForma(FORMA_DE_CREAR_BLOQUEO, crudo);
  if (!forma.ok) return forma;
  const { reservasAceptadas, ...pedido } = forma.valor;
  const ids = (reservasAceptadas ?? "").split(",").filter((v) => v !== "");
  if (!ids.every((v) => identificador.safeParse(v).success)) return err("PEDIDO_INVALIDO");
  return ok({ ...pedido, reservasAceptadas: ids });
}

export type PedidoDeCambiarDeHabitacion = Readonly<{
  estadiaId: string;
  versionEsperada: number;
  habitacionId: string;
}>;

export function leerElPedidoDeCambiarDeHabitacion(
  crudo: unknown,
): Pedido<PedidoDeCambiarDeHabitacion> {
  const forma = conForma(FORMA_DE_CAMBIAR_DE_HABITACION, crudo);
  return forma.ok ? ok(forma.valor) : forma;
}

export function leerElPedidoDeUnBloqueo(crudo: unknown): Pedido<PedidoDeUnBloqueo> {
  const forma = conForma(FORMA_DE_UN_BLOQUEO, crudo);
  if (!forma.ok) return forma;
  return ok({ bloqueoId: forma.valor.bloqueoId });
}
