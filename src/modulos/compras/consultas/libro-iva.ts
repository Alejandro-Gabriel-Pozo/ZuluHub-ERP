import {
  libroIvaComprasDentro,
  type EntradaDelLibroIva,
} from "../casos-de-uso/lectura-del-libro-iva";
import type { LibroIvaCompras } from "../dominio/libro-iva/datos";
import { type Lector, type RDeConsulta } from "./comun";

export type { EntradaDelLibroIva };

export function armarConsultasDelLibroIva(leer: Lector) {
  return {
    /**
     * El Libro IVA Compras de los meses entre `desde` y `hasta` (PR-LIVA-1): una fila por comprobante de proveedor (mercadería y gastos juntos) y una por cada anulación, en el mes en que se anula. Guard
     * `compras.exportar` y `costos.ver` (el libro lleva importes y se baja a Excel) y alcance TODAS (es del CUIT de la empresa); se rechaza antes de leer.
     */
    libroIvaCompras(
      contexto: Parameters<Lector>[0],
      entrada: EntradaDelLibroIva,
    ): Promise<RDeConsulta<LibroIvaCompras>> {
      return leer(contexto, ["compras.exportar", "costos.ver"], (tx) =>
        libroIvaComprasDentro(tx, contexto, entrada),
      ).then((r) => (r.ok ? r.valor : r));
    },
  };
}
