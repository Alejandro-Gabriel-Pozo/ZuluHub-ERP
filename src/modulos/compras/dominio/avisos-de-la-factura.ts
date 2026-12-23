import type { AlicuotaDeCompra } from "./comprobante";
import { esAlicuotaDeCompra, ivaDeLinea, netoDeLinea } from "./comprobante";
import { leerCantidadPositiva, leerImporte, leerPrecio } from "./decimal";

/**
 * Los dos avisos al cargar la factura sobre una compra ya recibida (dueño, 22/12/2026, DEC-COM-212). Avisan; no frenan ni cambian costo ni deuda. Pura: sin base ni reloj.
 *  - **Más cantidad**: lo facturado de un renglón (sumando sus líneas) es más que lo recibido.
 *  - **Otro precio**: lo recibido costó distinto de lo que dice la factura: el importe recibido no coincide (±1 centavo) NI con el neto de la línea de la factura NI con ese neto más su IVA, por la cantidad recibida. La compra sin factura no
 *    guarda si el precio se cargó con IVA o sin IVA (SUPUESTO, DEC-COM-220): así nunca avisa en falso, y no detecta un precio neto cargado justo como el bruto.
 * Lo que no se puede determinar (sin precio, un renglón que no existe, un texto que no es un número) no avisa.
 */
export type LineaParaAvisar = Readonly<{
  renglon: number;
  cantidadFacturada: string;
  precioNeto: string;
  alicuota: string | null;
}>;

export type RecibidoDeUnRenglon = Readonly<{ cantidadEnStock: string; importe: string | null }>;

export type AvisosDeLaFactura = Readonly<{ masCantidad: boolean; otroPrecio: boolean }>;

const TOLERANCIA_EN_CENTAVOS = 1n;

// Stryker disable next-line EqualityOperator: `>` y `>=` solo difieren con a = b, y ahí a - b y b - a son los dos 0.
const cerca = (a: bigint, b: bigint): boolean => (a > b ? a - b : b - a) <= TOLERANCIA_EN_CENTAVOS;

function otroPrecio(linea: LineaParaAvisar, recibido: RecibidoDeUnRenglon): boolean {
  if (recibido.importe === null) return false;
  const importe = leerImporte(recibido.importe);
  const cantidad = leerCantidadPositiva(recibido.cantidadEnStock);
  const precio = leerPrecio(linea.precioNeto);
  if (importe === null || cantidad === null || precio === null) return false;
  const neto = netoDeLinea(precio, cantidad);
  if (cerca(importe, neto)) return false;
  const alicuota: AlicuotaDeCompra | null =
    // Stryker disable next-line ConditionalExpression: sin el `!== null` es igual: `esAlicuotaDeCompra(null)` busca null en la lista de alícuotas y da false.
    linea.alicuota !== null && esAlicuotaDeCompra(linea.alicuota) ? linea.alicuota : null;
  return alicuota === null || !cerca(importe, neto + ivaDeLinea(neto, alicuota));
}

export function avisosDeLaFactura(
  lineas: readonly LineaParaAvisar[],
  recibidos: ReadonlyMap<number, RecibidoDeUnRenglon>,
): AvisosDeLaFactura {
  const facturado = new Map<number, bigint>();
  let distinto = false;
  for (const linea of lineas) {
    const recibido = recibidos.get(linea.renglon);
    const cantidad = leerCantidadPositiva(linea.cantidadFacturada);
    if (recibido === undefined) continue;
    if (cantidad !== null) {
      facturado.set(linea.renglon, (facturado.get(linea.renglon) ?? 0n) + cantidad);
    }
    distinto ||= otroPrecio(linea, recibido);
  }
  const masCantidad = [...facturado].some(([renglon, cantidad]) => {
    // Stryker disable next-line OptionalChaining,StringLiteral: `facturado` solo tiene renglones que están en `recibidos` (el `continue` de arriba), y su cantidad es un `string`: ni el `?.` ni el `?? ""` se ejercen.
    const recibida = leerCantidadPositiva(recibidos.get(renglon)?.cantidadEnStock ?? "");
    return recibida !== null && cantidad > recibida;
  });
  return { masCantidad, otroPrecio: distinto };
}
