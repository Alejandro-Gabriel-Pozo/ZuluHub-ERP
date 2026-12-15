import type { CondicionDeVenta, CondicionesDeVenta } from "./condicion-de-venta";
import { PRIMERA_VERSION_CON_CONDICION_DE_VENTA } from "./versiones-de-representacion";

export type { CondicionDeVenta, CondicionesDeVenta } from "./condicion-de-venta";

/**
 * La condición de venta que imprime un comprobante de esa versión (RG 1415, Anexo II, B.e; DEC-FIS-045): los CÓDIGOS en el orden canónico, sin
 * rótulo ni textos (los pone la vista con el catálogo). Nada si la versión no la lleva (1 a 6: lo sellado reimprime idéntico) o si el comprobante
 * no la tiene (emitido antes de 0188: no se inventa una condición que nadie eligió). Aparte de `modelo-de-impresion.ts`, que está en el tope de
 * líneas. Chequeo: `modelo-de-impresion-v7.test.ts`.
 */
export const condicionDeVentaSegunLaVersion = (
  version: number,
  condicion: CondicionesDeVenta | null,
): Readonly<{ condicionDeVenta?: readonly CondicionDeVenta[] }> =>
  version >= PRIMERA_VERSION_CON_CONDICION_DE_VENTA && condicion !== null
    ? { condicionDeVenta: [...condicion] }
    : {};
