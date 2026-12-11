import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import type { PeriodoDeServicio } from "./comprobante-nuevo";
import { PRIMERA_VERSION_CON_SERVICIO } from "./versiones-de-representacion";

/**
 * Lo que el modelo de impresión expone del servicio facturado (versión 5): el período y la fecha de vencimiento del pago que el comprobante
 * ya guardó. Son fechas civiles de Argentina (`YYYY-MM-DD`), tal cual se guardaron: nunca pasan por un instante ni por una zona horaria.
 * SIN rótulos: los pone la vista con textos del catálogo.
 */
export type ServicioImpreso = Readonly<{
  desde: FechaCivil;
  hasta: FechaCivil;
  vencimientoDePago: FechaCivil;
}>;

/**
 * El bloque de servicio de un comprobante de esa versión: nada si la versión no lo lleva (1 a 4: lo sellado reimprime idéntico) o si el
 * comprobante no tiene período (los de productos salen igual que con la 4). Una sola regla para la factura, la nota de crédito y la de
 * débito: depende de que el comprobante tenga período, no de su clase.
 */
export const servicioSegunLaVersion = (
  version: number,
  servicio: PeriodoDeServicio | null,
): Readonly<{ servicio?: ServicioImpreso }> =>
  version >= PRIMERA_VERSION_CON_SERVICIO && servicio !== null
    ? {
        servicio: {
          desde: servicio.desde,
          hasta: servicio.hasta,
          vencimientoDePago: servicio.vencimientoDePago,
        },
      }
    : {};
