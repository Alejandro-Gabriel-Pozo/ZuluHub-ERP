import { cantidadDesdeTexto } from "../../../primitivas/cantidad/cantidad";
import { porcentajeDesdeTexto } from "../../../primitivas/cantidad/porcentaje";
import { dividirRedondeando } from "../../../primitivas/cantidad/redondeo-entero";
import { importeATexto } from "../../../primitivas/dinero/importe";
import {
  multiplicarPrecioPorCantidad,
  quitarPorcentajeIncluido,
  restarExactos,
  type MontoExacto,
} from "../../../primitivas/dinero/monto-exacto";
import { precioUnitarioDesdeTexto } from "../../../primitivas/dinero/precio-unitario";
import { POLITICA_VIGENTE, redondear } from "../../../primitivas/dinero/redondeo";

/**
 * Precio sin IVA, food cost y margen de una receta (el dueño aceptó el 02/12/2026 calcularlos sobre el PRECIO SIN IVA y aprobó la maqueta con sus redondeos). Cálculo puro de dinero, en pesos argentinos:
 *  - precio sin IVA = precio con IVA ÷ (1 + alícuota ÷ 100), exacto (fracciones de enteros grandes, ningún número de coma flotante);
 *  - food cost = costo por unidad ÷ precio sin IVA × 100; margen = precio sin IVA − costo por unidad; margen % = margen ÷ precio sin IVA × 100.
 * UN solo redondeo, al final y con la política vigente del sistema (mitad hacia arriba, simétrica): importes a 2 decimales y porcentajes a 1. El costo por unidad y el precio llegan con sus 6 decimales (texto).
 * Un costo mayor que el precio da un food cost sobre 100 y un margen negativo, con su signo: ni se corta en 100 ni se pone en cero. Sin precio sin IVA positivo no hay con qué dividir: `null` (el llamador dice
 * «sin dato», nunca un número inventado). Los porcentajes salen como texto con un decimal («38.5», «-3.5»), no como `Porcentaje` (esa primitiva llega a 100 y un food cost puede pasarlo).
 */
export type ValoresDeVenta = Readonly<{
  /** El precio de venta sin IVA, a 2 decimales. */
  precioSinIva: string;
  /** Costo sobre precio sin IVA, en %, a 1 decimal; puede pasar de 100. */
  foodCost: string;
  /** Precio sin IVA menos costo, a 2 decimales y con signo. */
  margen: string;
  /** Margen sobre precio sin IVA, en %, a 1 decimal y con signo. */
  margenPorcentaje: string;
}>;

const PESOS = "ARS";

/** Un porcentaje con un decimal desde décimas enteras: 385 es «38.5», -35 es «-3.5», 5 es «0.5». */
function decimasATexto(decimas: bigint): string {
  const negativo = decimas < 0n;
  const absoluto = negativo ? -decimas : decimas;
  return `${negativo ? "-" : ""}${(absoluto / 10n).toString()}.${(absoluto % 10n).toString()}`;
}

/** `parte ÷ total × 100` a un decimal, redondeado una sola vez; `total` es positivo. */
function porcentajeConUnDecimal(parte: MontoExacto, total: MontoExacto): string {
  return decimasATexto(
    dividirRedondeando(
      parte.numerador * total.denominador * 1000n,
      parte.denominador * total.numerador,
      POLITICA_VIGENTE,
    ),
  );
}

/**
 * Los valores de venta de una unidad de la receta, o `null` si no se pueden calcular (el precio sin IVA no es positivo). Los tres textos de entrada son decimales exactos: el costo y el precio con IVA con hasta
 * 6 decimales y el IVA en puntos con hasta 4 («21», «10.5»); uno mal formado lanza (lo validan quienes lo arman).
 */
export function valoresDeVenta(
  costoPorUnidad: string,
  precioConIva: string,
  ivaEnPuntos: string,
): ValoresDeVenta | null {
  const unidad = cantidadDesdeTexto("1");
  const costo = multiplicarPrecioPorCantidad(
    PESOS,
    precioUnitarioDesdeTexto(costoPorUnidad),
    unidad,
  );
  const conIva = multiplicarPrecioPorCantidad(
    PESOS,
    precioUnitarioDesdeTexto(precioConIva),
    unidad,
  );
  const sinIva = quitarPorcentajeIncluido(conIva, porcentajeDesdeTexto(ivaEnPuntos));
  if (sinIva.numerador <= 0n) return null;
  const margen = restarExactos(sinIva, costo);
  return {
    precioSinIva: importeATexto(redondear(sinIva, POLITICA_VIGENTE)),
    foodCost: porcentajeConUnDecimal(costo, sinIva),
    margen: importeATexto(redondear(margen, POLITICA_VIGENTE)),
    margenPorcentaje: porcentajeConUnDecimal(margen, sinIva),
  };
}
