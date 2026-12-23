import { dividirRedondeando } from "../cantidad/redondeo-entero";
import { parsearDecimalFijo } from "../cantidad/decimal-fijo";
import { ErrorDeValor } from "../cantidad/errores";
import { err, ok, type Resultado } from "../resultado/resultado";
import { crearImporte, type Importe } from "./interno";
import { decimalesDe } from "./moneda";
import { POLITICA_VIGENTE } from "./redondeo";

/**
 * La aritmética exacta de una regla de tarifa (T2 de Reservas, DEC-RES-052 y DEC-RES-053): subir o bajar un precio un porcentaje con signo y redondear el resultado al paso
 * que eligió el hotel (a $ 100, a $ 1.000…), y multiplicar un precio por una cantidad entera (el suplemento por menor × menores). Todo con `bigint`; nunca `number` (ADR-006).
 * Un lugar para estas listas y estos límites: la base las copia en `tarifa_redondeo_ck` y `regla_tipo_ck` (0191) y la prueba de la migración compara las dos.
 */

/** Los pasos de redondeo admitidos (DEC-RES-053), en pesos y en texto decimal canónico. */
export const PASOS_DE_REDONDEO = ["0.01", "1", "10", "100", "1000"] as const;
export type PasoDeRedondeo = (typeof PASOS_DE_REDONDEO)[number];

/** Decimales de una variación porcentual y de una suma fija (`numeric(18,2)`). */
const ESCALA_DE_LA_VARIACION = 2;
const CIEN_POR_CIENTO = 100n * 10n ** BigInt(ESCALA_DE_LA_VARIACION);
/** Límites de la variación porcentual de una regla (DEC-RES-052), en centésimos de punto: −100 % deja el precio en cero; +1000 % lo multiplica por once. */
const VARIACION_MINIMA = -CIEN_POR_CIENTO;
const VARIACION_MAXIMA = 10n * CIEN_POR_CIENTO;
/** Lo que un campo tiene que dejar escribir de una variación: sus decimales y los enteros del tope. */
export const FORMA_DE_LA_VARIACION = {
  decimales: ESCALA_DE_LA_VARIACION,
  enterosMaximos: String(VARIACION_MAXIMA / 10n ** BigInt(ESCALA_DE_LA_VARIACION)).length,
} as const;

export type ErrorDeVariacion = "VARIACION_INVALIDA";

/** ¿Es uno de los pasos admitidos? (Lista de permitidos: lo demás no pasa.) */
export function esPasoDeRedondeo(texto: string): texto is PasoDeRedondeo {
  return (PASOS_DE_REDONDEO as readonly string[]).includes(texto);
}

/** La variación en centésimos de punto (−10000 a 100000), o el error si no es un decimal canónico de hasta dos decimales dentro de los límites. */
function variacionEnCentesimos(texto: string): Resultado<bigint, ErrorDeVariacion> {
  let unidades: bigint;
  try {
    // Stryker disable next-line StringLiteral: el nombre solo va en el mensaje del error, que acá se traduce a VARIACION_INVALIDA.
    unidades = parsearDecimalFijo(texto, ESCALA_DE_LA_VARIACION, "variación");
  } catch (error) {
    // Stryker disable next-line ConditionalExpression: `parsearDecimalFijo` solo lanza `ErrorDeValor`; la guarda existe para no tragar un fallo ajeno.
    if (error instanceof ErrorDeValor) return err("VARIACION_INVALIDA");
    throw error;
  }
  if (unidades < VARIACION_MINIMA || unidades > VARIACION_MAXIMA) return err("VARIACION_INVALIDA");
  return ok(unidades);
}

/** ¿Es una variación admitida (decimal canónico con signo, hasta dos decimales, de −100 a +1000)? Lo usa la validación de una regla antes de guardarla. */
export function esVariacionValida(texto: string): boolean {
  return variacionEnCentesimos(texto).ok;
}

/**
 * `base × (100 + puntos) / 100`, redondeado al múltiplo más cercano de `paso` con la política vigente (la mitad se aleja del cero). Ejemplo: 70.000 + 15 % con paso 1.000 da
 * 80.500 exactos → 81.000; con paso 100 da 80.500. El resultado puede ser cero (−100 %) y nunca es negativo si la base no lo es.
 */
export function variarPorcentaje(
  base: Importe,
  puntos: string,
  paso: PasoDeRedondeo,
): Resultado<Importe, ErrorDeVariacion> {
  const variacion = variacionEnCentesimos(puntos);
  if (!variacion.ok) return variacion;
  const decimales = decimalesDe(base.moneda);
  // Stryker disable next-line StringLiteral: el paso es de la lista cerrada y siempre se lee; el nombre solo iría en un mensaje de error.
  const pasoEnUnidades = parsearDecimalFijo(paso, decimales, "paso");
  const pasos = dividirRedondeando(
    base.unidades * (CIEN_POR_CIENTO + variacion.valor),
    CIEN_POR_CIENTO * pasoEnUnidades,
    POLITICA_VIGENTE,
  );
  return ok(crearImporte(base.moneda, pasos * pasoEnUnidades));
}

/** `precio × cantidad` exacto, con una cantidad entera de 0 a 99 (personas de una habitación). */
export function multiplicarPorPersonas(
  precio: Importe,
  cantidad: number,
): Resultado<Importe, "CANTIDAD_INVALIDA"> {
  if (!Number.isSafeInteger(cantidad) || cantidad < 0 || cantidad > 99) {
    return err("CANTIDAD_INVALIDA");
  }
  return ok(crearImporte(precio.moneda, precio.unidades * BigInt(cantidad)));
}
