import {
  CONDICIONES_DE_VENTA,
  esCondicionDeVenta,
  type CondicionDeVenta,
} from "../../../../../src/primitivas/comprobante-fiscal/condicion-de-venta";
import type { ClaveDeTexto } from "../../../../../src/capacidades/vocabulario/catalogo";
import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * La condición de venta en la web (DEC-FIS-045): el rótulo, las casillas de RCEL con sus textos y cómo se muestra lo elegido. La lista y su orden
 * son los de la primitiva (una sola fuente, la misma que valida el servidor); acá solo el texto de cada código, del catálogo. Lo usan Emitir,
 * Emitir desde una venta, Anular y la hoja impresa. Previene: una pantalla con una opción que el servidor no acepta o un texto distinto del
 * aprobado. Chequeo: `test/web/condicion-de-venta.test.ts`.
 */
export const CLAVE_DE_CONDICION_DE_VENTA = {
  CONTADO: "fiscal.pantalla.condicion_de_venta_contado",
  TARJETA_DEBITO: "fiscal.pantalla.condicion_de_venta_tarjeta_debito",
  TARJETA_CREDITO: "fiscal.pantalla.condicion_de_venta_tarjeta_credito",
  CUENTA_CORRIENTE: "fiscal.pantalla.condicion_de_venta_cuenta_corriente",
  CHEQUE: "fiscal.pantalla.condicion_de_venta_cheque",
  TRANSFERENCIA_BANCARIA: "fiscal.pantalla.condicion_de_venta_transferencia_bancaria",
  OTRA: "fiscal.pantalla.condicion_de_venta_otra",
  OTROS_MEDIOS_ELECTRONICOS: "fiscal.pantalla.condicion_de_venta_otros_medios_electronicos",
} as const satisfies Record<CondicionDeVenta, ClaveDeTexto>;

/** El grupo de casillas, con los textos resueltos: el rótulo y una opción por código, en el orden de RCEL. */
export type VistaDeCondicionDeVenta = Readonly<{
  nombre: string;
  opciones: readonly Readonly<{ id: CondicionDeVenta; etiqueta: string }>[];
}>;

export const vistaDeCondicionDeVenta = (d: DiccionarioResuelto): VistaDeCondicionDeVenta => ({
  nombre: texto(d, "fiscal.pantalla.condicion_de_venta"),
  opciones: CONDICIONES_DE_VENTA.map((id) => ({
    id,
    etiqueta: texto(d, CLAVE_DE_CONDICION_DE_VENTA[id]),
  })),
});

/**
 * Lo tildado, listo para el pedido: solo códigos de la lista y en su orden (no en el orden en que se tildó), así repetir el toque manda lo
 * mismo. Vacío si no se tildó nada: la pantalla no deja seguir y el servidor lo rechaza igual.
 */
export const condicionDeVentaDelPedido = (elegidas: readonly string[]): CondicionDeVenta[] =>
  CONDICIONES_DE_VENTA.filter((c) => elegidas.includes(c));

/**
 * Lo elegido como texto («Contado, Tarjeta de Débito»), SIEMPRE en el orden de la lista de RCEL (el mismo que se guarda y se imprime), no en el orden
 * en que se tildó: «Revisar» muestra lo que va a quedar en el papel. Un código que el catálogo no conoce se muestra tal cual, al final (no se oculta
 * ni se inventa).
 */
export const condicionDeVentaVisible = (
  d: DiccionarioResuelto,
  codigos: readonly string[],
): string =>
  [
    ...condicionDeVentaDelPedido(codigos).map((c) => texto(d, CLAVE_DE_CONDICION_DE_VENTA[c])),
    ...codigos.filter((c) => !esCondicionDeVenta(c)),
  ].join(", ");
