import { dividirRedondeando } from "../../../primitivas/cantidad/redondeo-entero";
import { POLITICA_VIGENTE } from "../../../primitivas/dinero/redondeo";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { leerCantidadPositiva, leerImporte } from "./decimal";

/**
 * Cuánto cubre un documento de una diferencia de la conciliación (PR-COM-DIF, DIF-1b; DEC-COM-172). Pura: sin reloj ni azar; todo en enteros exactos (centavos y diezmilésimas, ADR-006).
 * La base de datos repite SOLO los topes (un documento no cubre más que su importe, una diferencia no se cubre de más) y la capacidad de cada documento; esta función es la valoración.
 */

/** Con qué se compara cada documento: la fija la base al crear la diferencia, desde la factura que la originó (el IVA fue costo ⇒ `TOTAL`). */
export type BaseDeComparacion = "NETO" | "TOTAL";

/** Los importes de un comprobante de proveedor que cuentan para compararlo (texto decimal en pesos, como salen de la base). Los tributos (percepciones) no entran nunca. */
export type ImportesDeUnComprobante = Readonly<{
  netoGravado: string;
  noGravado: string;
  exento: string;
  iva: string;
}>;

/**
 * El importe comparable de una nota o una factura complementaria, en centavos: neto gravado + no gravado + exento, MÁS el IVA solo si la base de la diferencia es `TOTAL` (para quien no toma
 * crédito fiscal el IVA es costo). Se compara con la base de la DIFERENCIA, no con el crédito propio del documento. `null` si algún importe no es un decimal válido (no se inventa uno).
 */
export function importeComparable(
  comprobante: ImportesDeUnComprobante,
  base: BaseDeComparacion,
): bigint | null {
  const neto = leerImporte(comprobante.netoGravado);
  const noGravado = leerImporte(comprobante.noGravado);
  const exento = leerImporte(comprobante.exento);
  const iva = leerImporte(comprobante.iva);
  if (neto === null || noGravado === null || exento === null || iva === null) return null;
  return neto + noGravado + exento + (base === "TOTAL" ? iva : 0n);
}

/** El valor absoluto del importe de una diferencia, en centavos (el importe guardado lleva signo: de más o de menos); sin importe es 0. `null` si no es un decimal válido. */
export function topeDeLaDiferencia(importeDeLaDiferencia: string | null): bigint | null {
  if (importeDeLaDiferencia === null) return 0n;
  const importe = leerImporte(importeDeLaDiferencia);
  // Stryker disable next-line ConditionalExpression,EqualityOperator: `null < 0n` es falso (devuelve null igual) y con cero el signo no cambia el resultado
  return importe !== null && importe < 0n ? -importe : importe;
}

export type ErrorDeCobertura = "DOCUMENTO_SIN_SALDO" | "DOCUMENTO_DE_OTRA_CLASE";

/**
 * Lo que cubre una nota o una factura complementaria: lo que falta de la diferencia o lo que le queda al documento, el MENOR (la persona no escribe el importe). El último vínculo que completa
 * la diferencia toma el resto exacto: nunca sobra ni falta un centavo. Una diferencia sin importe (tope 0) se resuelve con un vínculo de importe cero. Sin saldo en el documento,
 * `DOCUMENTO_SIN_SALDO`. `falta` es lo que falta de la diferencia (siempre mayor que cero cuando el tope lo es: de lo contrario ya estaría resuelta).
 */
export function importeQueCubreUnComprobante(
  entrada: Readonly<{ tope: bigint; falta: bigint; capacidad: bigint; cubierto: bigint }>,
): Resultado<bigint, ErrorDeCobertura> {
  if (entrada.tope === 0n) return ok(0n);
  const queda = entrada.capacidad - entrada.cubierto;
  if (queda <= 0n) return err("DOCUMENTO_SIN_SALDO");
  // Stryker disable next-line EqualityOperator: con los dos iguales da lo mismo
  return ok(entrada.falta < queda ? entrada.falta : queda);
}

/**
 * Lo que cubre una línea de devolución, por CANTIDAD valorizada al precio unitario de la diferencia (`|importe| / cantidad de la diferencia`, un solo redondeo medio-arriba al centavo; sirve también
 * para una diferencia de precio): se toma la cantidad que hace falta para cubrir lo que falta, o la que le queda a la línea si es menor, y el importe nunca pasa de lo que falta (el último
 * toma el resto exacto). Sin cantidad en la diferencia no hay con qué valorizar. Una diferencia sin importe se resuelve con un vínculo de importe cero y la cantidad que cabe.
 */
export function cubrirConUnaDevolucion(
  entrada: Readonly<{
    importeDeLaDiferencia: string | null;
    cantidadDeLaDiferencia: string | null;
    /** Lo que falta de la diferencia, en centavos. */
    falta: bigint;
    /** La cantidad que todavía no cubrió la línea de la devolución (diezmilésimas). */
    cantidadQueQueda: bigint;
  }>,
): Resultado<Readonly<{ cantidad: bigint; importe: bigint }>, ErrorDeCobertura> {
  const tope = topeDeLaDiferencia(entrada.importeDeLaDiferencia);
  const cantidadDeLaDiferencia =
    entrada.cantidadDeLaDiferencia === null
      ? null
      : leerCantidadPositiva(entrada.cantidadDeLaDiferencia);
  if (tope === null || cantidadDeLaDiferencia === null) return err("DOCUMENTO_DE_OTRA_CLASE");
  if (entrada.cantidadQueQueda <= 0n) return err("DOCUMENTO_SIN_SALDO");
  if (tope === 0n) {
    // Stryker disable next-line EqualityOperator: con las dos iguales da lo mismo
    const cabe =
      entrada.cantidadQueQueda < cantidadDeLaDiferencia
        ? entrada.cantidadQueQueda
        : cantidadDeLaDiferencia;
    return ok({ cantidad: cabe, importe: 0n });
  }
  const necesaria = (entrada.falta * cantidadDeLaDiferencia + tope - 1n) / tope;
  // Stryker disable next-line EqualityOperator: con las dos iguales da lo mismo
  const cantidad = necesaria < entrada.cantidadQueQueda ? necesaria : entrada.cantidadQueQueda;
  const valor = dividirRedondeando(tope * cantidad, cantidadDeLaDiferencia, POLITICA_VIGENTE);
  // Stryker disable next-line EqualityOperator: con los dos iguales da lo mismo
  const importe = valor < entrada.falta ? valor : entrada.falta;
  if (importe <= 0n) return err("DOCUMENTO_SIN_SALDO");
  return ok({ cantidad, importe });
}
