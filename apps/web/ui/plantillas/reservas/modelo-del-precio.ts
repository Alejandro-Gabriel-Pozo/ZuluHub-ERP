import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { civil } from "./fechas-del-calendario";
import type { PrecioDeLaTarjeta } from "./vista-de-la-reserva";

/** Qué del precio se le ofrece a la persona en «Reserva»: «Editar» y «Quitar» una noche, «Copiar» a las que no tienen y regalar una noche. */
export type OfertasDelPrecio = Readonly<{
  ajustarPrecio: boolean;
  copiarPrecio: boolean;
  darCortesia: boolean;
}>;

/** El precio que entrega la composición: cada noche con sus conceptos, y el total. */
export type PrecioLeido = Readonly<{
  noches: readonly Readonly<{
    noche: string;
    total: string | null;
    conceptos: readonly Readonly<{ id: string; producto: string | null; importe: string }>[];
  }>[];
  total: string | null;
}>;

/**
 * El precio de una habitación en la ficha (DEC-RES-082): cada noche con su importe o «Sin precio», y el total. Solo da formato; no suma ni calcula. Con un importe suelto no hay noches, solo el total.
 * «Editar» y «Quitar» van en una noche con precio de una habitación abierta, con `ajustar`; «Copiar», además, solo si hay noches sin precio, con `copiar`; «Dar una noche de cortesía», en una noche sin
 * precio o que cobra algo, con `cortesia`. El servidor vuelve a decidir.
 */
export function precioDe(
  precio: PrecioLeido | null,
  puede: Readonly<{ ajustar: boolean; copiar: boolean; cortesia: boolean }>,
  d: DiccionarioResuelto,
): PrecioDeLaTarjeta | null {
  if (precio === null) return null;
  const mostrar = (importe: string | null) =>
    importe === null ? texto(d, "catalogo.precio.sin_precio") : formatearImporte(importe);
  const faltan = precio.noches.some((n) => n.total === null);
  return {
    titulo: texto(d, "fiscal.pantalla.emitir_precio"),
    noches: precio.noches.map((n) => {
      const conPrecio = n.conceptos.length > 0;
      return {
        noche: n.noche,
        fecha: fechaParaMostrar(civil(n.noche)),
        importe: mostrar(n.total),
        conceptos: n.conceptos.map((c) => ({
          id: c.id,
          nombre: c.producto ?? texto(d, "catalogo.carta.no_disponible"),
          importe: c.importe,
        })),
        editar: conPrecio && puede.ajustar,
        quitar: conPrecio && puede.ajustar,
        copiar: conPrecio && faltan && puede.copiar,
        // Una noche que ya está toda en cero no se vuelve a regalar.
        cortesia:
          puede.cortesia && (!conPrecio || n.conceptos.some((c) => Number(c.importe) !== 0)),
      };
    }),
    total: { rotulo: texto(d, "ventas.venta.total"), importe: mostrar(precio.total) },
    textos: {
      editar: texto(d, "catalogo.accion.editar"),
      quitar: texto(d, "catalogo.accion.quitar"),
      copiar: texto(d, "catalogo.accion.copiar"),
      cortesia: texto(d, "roles.accion.estadias.dar_cortesia"),
      importe: texto(d, "ventas.cobro.importe"),
      motivo: texto(d, "stock.accion.motivo"),
      guardar: texto(d, "catalogo.accion.guardar"),
      volver: texto(d, "ventas.ticket.volver"),
      cerrar: texto(d, "salon.texto.escritorio_cerrar"),
    },
  };
}
