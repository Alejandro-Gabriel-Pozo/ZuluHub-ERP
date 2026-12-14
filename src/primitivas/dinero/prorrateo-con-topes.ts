import { ErrorDeValor } from "../cantidad/errores";
import { crearImporte, type Importe } from "./interno";
import { exigirMismaMoneda } from "./moneda";
import { exactoDeImporte } from "./monto-exacto";
import { prorratearConSobranteAlPrimero } from "./prorrateo";

/**
 * Reparte VARIOS totales entre los mismos destinos, cada uno proporcional a los TOPES de los destinos (con `prorratearConSobranteAlPrimero`: el piso en centavos y el sobrante del redondeo al primero,
 * la regla del dueño del 21/11/2026 para los repartos), sin que lo que un destino recibe entre todos los totales pase de su tope. Devuelve `partes[j][k]`: lo del total `j` en el destino `k`.
 *
 * El redondeo puede dejar a un destino por encima de su tope (el sobrante de cada total va al primero; pasa cuando los totales casi llenan los topes): lo que sobra se corre de a un centavo al primer
 * destino con lugar, empezando por el ÚLTIMO total. La suma de cada total no cambia y, como los totales no pasan de los topes, siempre hay un destino con lugar.
 *
 * Caso de uso: las retenciones de un pago repartidas entre las facturas que el pago cancela, cada una proporcional a lo que el pago imputa a cada factura (DEC-COM-176).
 * Supuestos: una sola moneda; ningún total ni tope negativo (`FUERA_DE_RANGO` y `PESOS_INVALIDOS`); la suma de los totales no pasa de la de los topes (`FUERA_DE_RANGO`).
 */
export function prorratearVariosConTopes(
  totales: readonly Importe[],
  topes: readonly Importe[],
): Importe[][] {
  // La moneda de referencia es la del primero; sin ningún importe, los ciclos no corren y el resultado es una lista vacía.
  const todos = [...totales, ...topes];
  const monedaDe = (): Importe["moneda"] => (todos[0] as Importe).moneda;
  for (const importe of todos) exigirMismaMoneda(monedaDe(), importe.moneda);
  const suma = (importes: readonly Importe[]): bigint =>
    importes.reduce((acumulado, i) => acumulado + i.unidades, 0n);
  if (suma(totales) > suma(topes)) {
    throw new ErrorDeValor("FUERA_DE_RANGO", "prorrateo con topes: los totales superan los topes");
  }
  const pesos = topes.map(exactoDeImporte);
  const partes = totales.map((total) =>
    prorratearConSobranteAlPrimero(total, pesos).map((parte) => parte.unidades),
  );
  const unidad = (fila: readonly bigint[], k: number): bigint => fila[k] as bigint;
  const recibido = (k: number): bigint =>
    partes.reduce((acumulado, fila) => acumulado + unidad(fila, k), 0n);
  for (const [k, tope] of topes.entries()) {
    for (const fila of [...partes].reverse()) {
      while (recibido(k) > tope.unidades && unidad(fila, k) > 0n) {
        const destino = topes.findIndex((t, d) => recibido(d) < t.unidades);
        fila[k] = unidad(fila, k) - 1n;
        fila[destino] = unidad(fila, destino) + 1n;
      }
    }
  }
  return partes.map((fila) => fila.map((unidades) => crearImporte(monedaDe(), unidades)));
}
