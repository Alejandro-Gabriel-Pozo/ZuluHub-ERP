import { z } from "zod";
import { err, ok } from "../primitivas/resultado/resultado";
import { identificador, texto } from "./entradas-de-facturacion-lectura";
import { conForma, FECHA, type Pedido } from "./entradas-de-reservas";

/** La entrada de la pantalla «Bloqueos» de Reservas: de lo que mandan los formularios a lo que aceptan los casos de uso. Pura: sin base ni servidor. */

const FORMA_DE_CREAR_BLOQUEO = z
  .object({
    claveDeCreacion: identificador,
    habitacionId: identificador,
    desde: FECHA,
    /** Obligatorio, salvo sin fin: ahí no se manda (o vacío). */
    hasta: z.union([FECHA, z.literal("")]).optional(),
    /** `HH:MM`, o vacío: las valida el dominio. */
    horaDesde: texto.optional(),
    horaHasta: texto.optional(),
    sinFin: z.boolean().optional(),
    motivo: texto,
    /** Los ids de las reservas que se mostraron, separados por coma. */
    // fuente-unica: ajeno — cota de forma de la frontera sobre el pedido sin interpretar; una habitación puede juntar muchas reservas en un bloqueo largo
    reservasAceptadas: z.string().max(20_000).optional(),
  })
  .refine((p) => p.sinFin === true || (p.hasta !== undefined && p.hasta !== ""));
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
  hasta?: string | undefined;
  horaDesde?: string | undefined;
  horaHasta?: string | undefined;
  sinFin?: boolean | undefined;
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
