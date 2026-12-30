import { leerImporte, leerPrecioPositivo, textoDeImporte, textoDePrecio } from "./decimal";

/**
 * Una factura en dólares se carga EN PESOS con la cotización de la factura, anotando el importe original y la cotización (dueño, A-116 53; DEC-COM-274). Es solo la anotación: ninguna cuenta sale de acá,
 * la deuda, el libro de IVA y el costo siguen siendo los pesos cargados. La moneda es el dólar (la única que el dueño pidió).
 */
export type EnDolares = Readonly<{ totalOriginal: string; cotizacion: string }>;

/** `null`: en pesos; `undefined`: no tiene la forma (incompleto, cero, negativo o con un campo de más), se rechaza. */
export function leerEnDolares(valor: unknown): EnDolares | null | undefined {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== "object" || Array.isArray(valor)) return undefined;
  const { totalOriginal, cotizacion, ...resto } = valor as Record<string, unknown>;
  if (Object.keys(resto).length > 0) return undefined;
  if (typeof totalOriginal !== "string" || typeof cotizacion !== "string") return undefined;
  const total = leerImporte(totalOriginal);
  const cambio = leerPrecioPositivo(cotizacion);
  if (total === null || total <= 0n || cambio === null) return undefined;
  return { totalOriginal: textoDeImporte(total), cotizacion: textoDePrecio(cambio) };
}

/** Lo que suma a la huella del pedido; nada si es en pesos (lo ya guardado sigue dando la misma huella). */
export const camposDeHuellaEnDolares = (dolares: EnDolares | undefined): string[] =>
  dolares === undefined ? [] : [`en-dolares:${dolares.totalOriginal}@${dolares.cotizacion}`];
