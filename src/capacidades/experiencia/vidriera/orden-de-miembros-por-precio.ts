import { ErrorDeValor } from "../../../primitivas/cantidad/errores";
import { parsearDecimalFijo } from "../../../primitivas/cantidad/decimal-fijo";
import { DECIMALES_DE_PRECIO_UNITARIO } from "../../../primitivas/dinero/precio-unitario";

/**
 * «Mayor precio primero» (dueño, 11/12/2026, «Sí, aprobado, empezá por la 1»): la ÚNICA regla de cómo se ordenan los miembros de una familia cuando la familia lo pide. La usan la carta
 * pública y el POS: dos copias podrían dar dos órdenes distintos para la misma familia. Sin ella (apagado) rige el orden de alta en la familia, como siempre.
 *
 *  - El precio de un miembro es el MÁS ALTO de los suyos: con medidas, el de la medida más cara (la botella, no la copa; supuesto confirmado por el dueño); sin medidas, el único.
 *  - La comparación es decimal EXACTA (enteros grandes, nunca coma flotante; ADR-006).
 *  - Sin precio (ninguno, o un texto que no es un importe) va al final: nunca se adivina uno.
 *  - Desempate ESTABLE: a igual precio queda el orden en que llegaron (el de alta en la familia). Una función pura: no muta lo que recibe.
 */
export function precioMasAltoDe(precios: readonly string[]): bigint | null {
  let mayor: bigint | null = null;
  for (const texto of precios) {
    const unidades = unidadesDePrecio(texto);
    if (unidades === null) continue;
    // Stryker disable next-line EqualityOperator: con dos precios iguales da lo mismo cuál se guarda (el mismo valor).
    if (mayor === null || unidades > mayor) mayor = unidades;
  }
  return mayor;
}

/**
 * Un precio de venta en unidades enteras de `DECIMALES_DE_PRECIO_UNITARIO`, o `null` si el texto no es un importe o es negativo (cuenta como «sin precio»). La comparación de precios es siempre sobre
 * estas unidades (decimal exacto, nunca coma flotante ni orden de texto). Un error que no es de valor se relanza: es un defecto, no un dato malo.
 */
function unidadesDePrecio(texto: string): bigint | null {
  let unidades: bigint;
  try {
    // Stryker disable next-line StringLiteral: el nombre solo va en el mensaje del error, que acá se descarta (un texto que no es un importe cuenta como «sin precio»).
    unidades = parsearDecimalFijo(texto, DECIMALES_DE_PRECIO_UNITARIO, "precio");
  } catch (error) {
    if (error instanceof ErrorDeValor) return null;
    throw error;
  }
  // Un importe negativo no es un precio de venta: cuenta como «sin precio».
  return unidades < 0n ? null : unidades;
}

/**
 * El precio MÁS BAJO de una lista, como el texto que vino (para formatearlo con el mismo formato de siempre), o `null` si ninguno es un importe (desde 17/12/2026: la tarjeta de una familia del POS
 * con precios distintos dice «desde $ …»). Mismo criterio que `precioMasAltoDe`: decimal exacto, lo inválido o negativo no cuenta y el cero es un precio. A igual valor gana el primero que llegó
 * (determinista), y el orden de la lista no cambia el valor que se devuelve.
 */
export function precioMasBajoDe(precios: readonly string[]): string | null {
  let menor: bigint | null = null;
  let texto: string | null = null;
  for (const candidato of precios) {
    const unidades = unidadesDePrecio(candidato);
    if (unidades === null) continue;
    if (menor === null || unidades < menor) {
      menor = unidades;
      texto = candidato;
    }
  }
  return texto;
}

/** Los miembros, de mayor a menor precio (`preciosDe` da todos los precios de cada uno); los sin precio al final; a igual precio, el orden de llegada. */
export function ordenarPorMayorPrecio<M>(
  miembros: readonly M[],
  preciosDe: (miembro: M) => readonly string[],
): readonly M[] {
  return (
    miembros
      .map((miembro, lugar) => ({ miembro, lugar, precio: precioMasAltoDe(preciosDe(miembro)) }))
      // `Array.prototype.sort` es ESTABLE (ES2019): el desempate por `lugar` (empates y sin precio entre sí), la rama «a sin precio» (si `a` no tiene precio y `b` sí, ya cae en `1` por la
      // comparación de abajo) y el `>=` del último renglón (los iguales ya salieron antes) no cambian el resultado. Se dejan explícitos para no depender de ello sin decirlo; el efecto observable
      // lo cubren las pruebas de empates, de sin precio, de cero y de listas largas contra una referencia.
      .sort((a, b) => {
        // Stryker disable next-line ConditionalExpression,EqualityOperator,ArithmeticOperator: ver arriba (desempate redundante con el orden estable).
        if (a.precio === null && b.precio === null) return a.lugar - b.lugar;
        // Stryker disable next-line ConditionalExpression: ver arriba (con `a` sin precio y `b` con precio, la comparación final también da 1).
        if (a.precio === null) return 1;
        if (b.precio === null) return -1;
        // Stryker disable next-line ConditionalExpression,ArithmeticOperator: ver arriba (desempate redundante con el orden estable).
        if (a.precio === b.precio) return a.lugar - b.lugar;
        // Stryker disable next-line EqualityOperator: ver arriba (los iguales ya salieron en el renglón anterior).
        return a.precio > b.precio ? -1 : 1;
      })
      .map((x) => x.miembro)
  );
}
