import {
  formatearDecimalFijo,
  parsearDecimalFijo,
} from "../../../primitivas/cantidad/decimal-fijo";
import { valoresDeVenta, type ValoresDeVenta } from "./valores-de-venta";

/**
 * El plato completo con UNA opción elegible (guarnición, salsa): costo de la parte fija + costo de la opción, contra el precio de venta + lo que se cobra de más por esa opción (el dueño aceptó el
 * 16/12/2026 calcular el food cost «con el recargo»). Cálculo puro de dinero, en pesos argentinos: las dos sumas son exactas en la escala del costo y del precio (6 decimales: ni `Number` ni
 * redondeo intermedio) y el único redondeo, el de importes a 2 decimales y porcentajes a 1, lo hace `valoresDeVenta` al final. Lo que no se sabe es `null`, nunca cero: la parte fija o la opción sin costo
 * dejan el plato sin costo ni margen; un producto sin precio de una unidad (o sin alícuota) deja el costo del plato pero no el food cost ni el margen.
 * Previene: un plato con guarnición que se muestra más barato por tratar «sin costo» como cero, y un margen calculado sin contar lo que se cobra aparte por la opción.
 */
const ESCALA = 6;

export type PlatoConOpcion = Readonly<{
  /** Costo de la parte fija más la opción, 6 decimales, o `null` si alguna de las dos no tiene costo. */
  costo: string | null;
  /** Precio sin IVA (con el recargo), food cost y margen sobre ese costo; `null` si no se pueden calcular. */
  venta: ValoresDeVenta | null;
}>;

export function platoConOpcion(
  datos: Readonly<{
    /** Costo de una unidad de la receta (parte fija), 6 decimales; `null` si está incompleto. */
    costoFijo: string | null;
    /** Costo de lo que consume la opción por unidad vendida, 6 decimales; `null` si no se sabe. */
    costoDeLaOpcion: string | null;
    /** Precio de UNA unidad del producto, con IVA, 6 decimales; `null` si no hay uno solo. */
    precioConIva: string | null;
    /** Alícuota del producto en puntos; `null` si no la lleva. */
    ivaEnPuntos: string | null;
    /** Lo que se cobra de más por la opción, con IVA, 6 decimales (`"0.000000"` si no se cobra). */
    recargoConIva: string;
  }>,
): PlatoConOpcion {
  if (datos.costoFijo === null || datos.costoDeLaOpcion === null)
    return { costo: null, venta: null };
  const costo = formatearDecimalFijo(
    parsearDecimalFijo(datos.costoFijo, ESCALA, "costo fijo") +
      parsearDecimalFijo(datos.costoDeLaOpcion, ESCALA, "costo de la opción"),
    ESCALA,
  );
  if (datos.precioConIva === null || datos.ivaEnPuntos === null) return { costo, venta: null };
  const precio = formatearDecimalFijo(
    parsearDecimalFijo(datos.precioConIva, ESCALA, "precio") +
      parsearDecimalFijo(datos.recargoConIva, ESCALA, "recargo"),
    ESCALA,
  );
  return { costo, venta: valoresDeVenta(costo, precio, datos.ivaEnPuntos) };
}
