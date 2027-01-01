import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import type { OfertaDeCobro } from "./enlace-a-la-cuenta";
import { rutaDeCargarALaHabitacion, rutaDeLaCuenta } from "./rutas-de-reservas";
import type { CargarALaHabitacion } from "./vista-de-la-reserva";

/** Lo que hace falta para cargar: los de la venta a la habitación y los dos sin los cuales Venta rápida no abre. */
const PERMISOS_PARA_CARGAR = [
  "estadias.cargar_consumo",
  "cuentas.abrir",
  "cuentas.agregar_linea",
  "cuentas.cerrar",
  "ventas.ver",
  "productos.ver",
] as const;

/** La oferta del enlace: la primera que falte, con el motivo que la nombra (DEC-PAN-138); si no falta ninguna, permitido. */
export async function ofertaParaCargar(
  ofrecer: (accion: (typeof PERMISOS_PARA_CARGAR)[number]) => Promise<OfertaDeCobro>,
): Promise<OfertaDeCobro> {
  for (const accion of PERMISOS_PARA_CARGAR) {
    const oferta = await ofrecer(accion);
    if (!oferta.permitida) return oferta;
  }
  return { permitida: true, motivo: null };
}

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
