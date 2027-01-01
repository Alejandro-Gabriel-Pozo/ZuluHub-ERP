import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import type { OfertaDeCobro } from "./enlace-a-la-cuenta";
import { rutaDeCargarALaHabitacion, rutaDeLaCuenta } from "./rutas-de-reservas";
import type { CargarALaHabitacion } from "./vista-de-la-reserva";

/**
 * «Cargar a la habitación» desde la reserva, para cobrar una entrada anticipada o una salida tarde con el precio del catálogo: lleva a la venta que ya existe, con la habitación elegida. Apagado y con su
 * motivo si falta un permiso o la habitación no permite consumos; lo demás lo decide la venta. `puedeVerCuenta`: para mirar antes si ya se cargó.
 */
export function cargarElRecargo(
  estadia: Readonly<{ id: string; permiteConsumos?: boolean | undefined }>,
  reservaId: string,
  oferta: OfertaDeCobro | null | undefined,
  puedeVerCuenta: boolean | undefined,
  d: DiccionarioResuelto,
): CargarALaHabitacion | null {
  if (oferta == null) return null;
  const motivo =
    estadia.permiteConsumos === false ? texto(d, "ventas.habitacion.sin_consumos") : oferta.motivo;
  const apagado = !oferta.permitida || estadia.permiteConsumos === false;
  return {
    texto: texto(d, "ventas.habitacion.cargar"),
    href: apagado ? null : rutaDeCargarALaHabitacion(estadia.id, reservaId),
    motivo: apagado ? motivo : null,
    cuenta:
      puedeVerCuenta === true
        ? {
            texto: texto(d, "ventas.venta.ver_cuenta"),
            href: rutaDeLaCuenta(estadia.id, reservaId),
          }
        : null,
  };
}
