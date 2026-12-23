import { ErrorDeValor } from "../cantidad/errores";
import { crearImporte, type Importe } from "./interno";
import { exigirMismaMoneda } from "./moneda";
import { exactoDeImporte } from "./monto-exacto";
import { prorratear } from "./prorrateo";

/**
 * Reparte VARIOS totales entre los mismos destinos, cada uno proporcional a los TOPES de los destinos (con `prorratear` y desempate `MAYOR_IMPORTE`: el centavo al mayor resto, después al de mayor
 * importe y después al orden de la lista; DEC-COM-218), sin que lo que un destino recibe entre todos los totales pase de su tope. Devuelve `partes[j][k]`: lo del total `j` en el destino `k`.
 *
 * Cada total redondea por su cuenta, así que entre varios pueden dejar a un destino por encima de su tope (pasa cuando los totales casi llenan los topes). Lo que sobra se corre de a un centavo,
 * empezando por el ÚLTIMO total que había redondeado hacia arriba en ese destino, al destino con lugar que elige la misma regla: primero uno que ese total redondeó hacia abajo (el de mayor resto),
 * después el de mayor tope y después el orden de la lista. La suma de cada total no cambia y, como los totales no pasan de los topes, siempre hay un destino con lugar.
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
    prorratear(total, pesos, { desempate: "MAYOR_IMPORTE" }).map((parte) => parte.unidades),
  );
  const unidad = (fila: readonly bigint[], k: number): bigint => fila[k] as bigint;
  const recibido = (k: number): bigint =>
    partes.reduce((acumulado, fila) => acumulado + unidad(fila, k), 0n);
  const sumaDeTopes = suma(topes);
  // La parte exacta del total `j` en el destino `d` es `exacta / sumaDeTopes`. Solo se pide cuando un destino pasó su tope, así que los topes no suman cero.
  const exacta = (j: number, d: number): bigint =>
    (totales[j] as Importe).unidades * (topes[d] as Importe).unidades;
  const redondeoHaciaArriba = (j: number, k: number): boolean =>
    unidad(partes[j] as bigint[], k) * sumaDeTopes > exacta(j, k);
  /** El resto que el total `j` no llegó a cobrar en `d`; cero si ese destino ya se redondeó hacia arriba o la parte era exacta. */
  const restoPendiente = (j: number, d: number): bigint =>
    redondeoHaciaArriba(j, d) ? 0n : exacta(j, d) % sumaDeTopes;
  const destinoPara = (j: number): number => {
    const conLugar = topes.flatMap((t, d) => (recibido(d) < t.unidades ? [d] : []));
    return conLugar.reduce((mejor, d) => {
      const [restoNuevo, restoMejor] = [restoPendiente(j, d), restoPendiente(j, mejor)];
      // Stryker disable next-line EqualityOperator: equivalente; los iguales no llegan acá, así que `>` y `>=` eligen igual.
      if (restoNuevo !== restoMejor) return restoNuevo > restoMejor ? d : mejor;
      return (topes[d] as Importe).unidades > (topes[mejor] as Importe).unidades ? d : mejor;
    });
  };
  for (const [k, tope] of topes.entries()) {
    while (recibido(k) > tope.unidades) {
      const j = partes.findLastIndex((_, i) => redondeoHaciaArriba(i, k));
      const fila = partes[j] as bigint[];
      const destino = destinoPara(j);
      fila[k] = unidad(fila, k) - 1n;
      fila[destino] = unidad(fila, destino) + 1n;
    }
  }
  return partes.map((fila) => fila.map((unidades) => crearImporte(monedaDe(), unidades)));
}
