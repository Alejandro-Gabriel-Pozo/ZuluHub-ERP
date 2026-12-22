import { texto } from "../../../../../../src/capacidades/vocabulario/vocabulario";
import { textosDeNuevaCompra, type TextosDeNuevaCompra } from "../nueva/textos-de-nueva-compra";

/** Los textos de «Cargar factura» sobre una compra ya recibida: todos ya existían en el catálogo. */
export type TextosDeFacturaDeLaCompra = Readonly<{
  cargarFactura: string;
  enviando: string;
  reintentar: string;
  /** Los textos del formulario de la factura (el mismo bloque de «Nueva compra»). */
  factura: TextosDeNuevaCompra;
}>;

export function textosDeFacturaDeLaCompra(): TextosDeFacturaDeLaCompra {
  return {
    cargarFactura: texto({}, "compras.factura.cargar_factura"),
    enviando: texto({}, "conexion.enviando"),
    reintentar: texto({}, "estado.reintentar"),
    factura: textosDeNuevaCompra(),
  };
}
