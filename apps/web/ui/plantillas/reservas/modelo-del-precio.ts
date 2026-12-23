import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { civil } from "./fechas-del-calendario";
import type { PrecioDeLaTarjeta } from "./vista-de-la-reserva";

/**
 * El precio de una habitación en la ficha (DEC-RES-081): cada noche con su importe o «Sin precio», y el total. Solo da formato a lo que entrega el servidor; no suma ni calcula. Con un importe
 * suelto no hay noches, solo el total.
 */
export function precioDe(
  precio: Readonly<{
    noches: readonly Readonly<{ noche: string; total: string | null }>[];
    total: string | null;
  }> | null,
  d: DiccionarioResuelto,
): PrecioDeLaTarjeta | null {
  if (precio === null) return null;
  const mostrar = (importe: string | null) =>
    importe === null ? texto(d, "catalogo.precio.sin_precio") : formatearImporte(importe);
  return {
    titulo: texto(d, "fiscal.pantalla.emitir_precio"),
    noches: precio.noches.map((n) => ({
      fecha: fechaParaMostrar(civil(n.noche)),
      importe: mostrar(n.total),
    })),
    total: { rotulo: texto(d, "ventas.venta.total"), importe: mostrar(precio.total) },
  };
}
