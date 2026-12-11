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
    let unidades: bigint;
    try {
      // Stryker disable next-line StringLiteral: el nombre solo va en el mensaje del error, que acá se descarta (un texto que no es un importe cuenta como «sin precio»).
      unidades = parsearDecimalFijo(texto, DECIMALES_DE_PRECIO_UNITARIO, "precio");
    } catch (error) {
      if (error instanceof ErrorDeValor) continue;
      throw error;
    }
    // Un importe negativo no es un precio de venta: cuenta como «sin precio».
    if (unidades < 0n) continue;
    // Stryker disable next-line EqualityOperator: con dos precios iguales da lo mismo cuál se guarda (el mismo valor).
    if (mayor === null || unidades > mayor) mayor = unidades;
  }
  return mayor;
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
