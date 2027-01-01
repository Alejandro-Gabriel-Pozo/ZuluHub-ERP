import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import {
  lineasDelPedido,
  type CotizacionDeLaVenta,
  type LineaDeLaVenta,
} from "../venta/modelo-de-la-cuenta";
import type { ProductoDeLaVenta } from "../venta/modelo-de-venta-rapida";
import type { IdsDeLaVenta } from "./modelo-de-cobro";
import type { VentaACuenta } from "./modelo-de-vender-a-cuenta";

/** Una habitación con huésped, como la entrega el servidor. `puedeCargar` lo decide él: la pantalla solo lo muestra. */
export type HabitacionParaElegir = Readonly<{
  estadiaId: string;
  habitacion: string;
  titular: string;
  puedeCargar: boolean;
}>;

export type TextosDeCargarALaHabitacion = Readonly<{
  cargar: string;
  elegir: string;
  sinHuespedes: string;
  sinConsumos: string;
}>;

/** Lo que hace falta para cambiar un importe al cargar (DEC-VEN-196). La página lo pasa SOLO a quien tiene el permiso; el servidor lo vuelve a exigir al escribir. */
export type CambioDeImporte = Readonly<{
  /** La cotización del servidor (una lectura): da el precio de lista de cada línea y el total con lo escrito. */
  cotizar: (pedido: unknown) => Promise<Respuesta<CotizacionDeLaVenta>>;
  productos: readonly ProductoDeLaVenta[];
}>;

/** Lo que el cobro necesita para ofrecer la hoja. Sin esto, el cobro no ofrece «Cargar a la habitación». */
export type CargaALaHabitacionDelCobro = Readonly<{
  habitaciones: readonly HabitacionParaElegir[];
  confirmar: (pedido: unknown) => Promise<Respuesta<VentaACuenta>>;
  textos: TextosDeCargarALaHabitacion;
  /** La estadía desde cuya reserva se vino; queda elegida si está en la lista y permite cargar (se puede cambiar). */
  elegidaDeEntrada?: string | undefined;
  /** Solo para quien puede cambiar el importe al cargar; sin esto, la hoja no muestra ningún campo. */
  cambioDeImporte?: CambioDeImporte | undefined;
}>;

/**
 * El pedido de cargar a la habitación: el de la venta a cuenta con la ESTADÍA en vez del cliente y los mismos ids del intento de cobro, así repetir el envío devuelve el mismo ticket.
 * `sinLineas`: la cuenta ya existe (la mesa). `null` si hay líneas que no se pueden mandar: nunca un pedido a medias.
 */
export function pedidoDeCargarALaHabitacion(
  entrada: Readonly<{
    ids: IdsDeLaVenta;
    estadiaId: string;
    cuenta: readonly LineaDeLaVenta[];
    total: Readonly<{ moneda: string; monto: string }>;
    confirmaciones?: readonly string[] | undefined;
    sinLineas?: boolean | undefined;
  }>,
): Readonly<Record<string, unknown>> | null {
  const lineas =
    entrada.sinLineas === true ? [] : lineasDelPedido(entrada.ids.lineas, entrada.cuenta);
  if (lineas === null) return null;
  return {
    cuentaId: entrada.ids.cuentaId,
    ejemplarId: entrada.ids.ejemplarId,
    estadiaId: entrada.estadiaId,
    ...(entrada.sinLineas === true ? {} : { lineas }),
    totalEsperado: { moneda: entrada.total.moneda, monto: entrada.total.monto },
    ...(entrada.confirmaciones === undefined ? {} : { confirmaciones: entrada.confirmaciones }),
  };
}
