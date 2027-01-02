import { cantidadDesdeTexto } from "../../../primitivas/cantidad/cantidad";
import { importeCero, importesIguales, type Importe } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { multiplicarPrecioPorCantidad } from "../../../primitivas/dinero/monto-exacto";
import { precioUnitarioDesdeTexto } from "../../../primitivas/dinero/precio-unitario";
import { POLITICA_VIGENTE, redondear } from "../../../primitivas/dinero/redondeo";

/** El tope de la columna `cuota_de_abono.importe` (0441): menos de mil millones. */
const MAXIMO_EN_CENTAVOS = 99_999_999_999n;

/**
 * El importe de una cuota: el precio vigente del plan (hasta 6 decimales) como lo cobraría un ticket de UNA unidad, con el redondeo único del sistema (así el cobro coincide al centavo).
 * `null`: sin precio, precio cero o más grande que lo que entra en una cuota. Previene: una cuota de cero, o una que después no se puede cobrar por un centavo.
 */
export function importeDeLaCuota(precio: string | null): Importe | null {
  if (precio === null) return null;
  const importe = redondear(
    multiplicarPrecioPorCantidad(ARS, precioUnitarioDesdeTexto(precio), cantidadDesdeTexto("1")),
    POLITICA_VIGENTE,
  );
  if (importesIguales(importe, importeCero(ARS)) || importe.unidades > MAXIMO_EN_CENTAVOS) {
    return null;
  }
  return importe;
}
