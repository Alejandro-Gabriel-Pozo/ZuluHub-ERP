import { formatearCantidad, formatearFecha } from "../../../patrones/formato-fiscal";
import { rutaDeLaFichaDelTicket } from "../../venta/rutas-de-venta";

/** El modelo de vista de «Ventas sin descontar» (DEC-STK-030): una tarjeta por pendiente, en el orden del servidor (lo más viejo primero). Puro: lo que se puede y los motivos los decide el servidor. */

type PendienteDeLaComposicion = Readonly<{
  id: string;
  fecha: string;
  ticket: Readonly<{ id: string; numero: number }> | null;
  nombre: string | null;
  cantidad: string;
  motivo: string;
  sePuedeDescontar: boolean;
  conteoPosterior: string | null;
}>;

export type SinDescontarDeLaComposicion = Readonly<{
  filas: readonly PendienteDeLaComposicion[];
  hayMas: boolean;
}>;

export type TarjetaDeSinDescontar = Readonly<{
  id: string;
  nombre: string;
  fecha: string;
  ticket: string | null;
  /** La ficha del ticket; `null` si no hay ticket o quien mira no puede verla. */
  href: string | null;
  cantidad: string;
  motivo: string;
  sePuedeDescontar: boolean;
  aviso: string | null;
}>;

export type VistaDeSinDescontar = Readonly<{
  tarjetas: readonly TarjetaDeSinDescontar[];
  hayMas: boolean;
}>;

export type TextosDelModelo = Readonly<{
  ticket: (numero: number) => string;
  /** El motivo de un código; `sinDetalle` para lo anotado sin lo vendido. */
  motivo: (codigo: string) => string;
  sinDetalle: string;
  conteo: (fecha: string) => string;
}>;

export function armarSinDescontar(
  dato: SinDescontarDeLaComposicion,
  textos: TextosDelModelo,
  conEnlaceAlTicket: boolean,
): VistaDeSinDescontar {
  return {
    hayMas: dato.hayMas,
    tarjetas: dato.filas.map((f) => ({
      id: f.id,
      nombre: f.nombre ?? "",
      fecha: formatearFecha(f.fecha),
      ticket: f.ticket === null ? null : textos.ticket(f.ticket.numero),
      href: f.ticket === null || !conEnlaceAlTicket ? null : rutaDeLaFichaDelTicket(f.ticket.id),
      cantidad: formatearCantidad(f.cantidad),
      motivo:
        !f.sePuedeDescontar && f.motivo !== "OPCION_CON_CONSUMO_EN_VENTA_POR_PESO"
          ? textos.sinDetalle
          : textos.motivo(f.motivo),
      sePuedeDescontar: f.sePuedeDescontar,
      aviso: f.conteoPosterior === null ? null : textos.conteo(f.conteoPosterior.slice(0, 10)),
    })),
  };
}
