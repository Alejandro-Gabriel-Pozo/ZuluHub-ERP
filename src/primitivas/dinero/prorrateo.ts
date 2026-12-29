import { ErrorDeValor } from "../cantidad/errores";
import {
  crearImporte,
  crearPrecioUnitario,
  mcm,
  type Importe,
  type MontoExacto,
  type PrecioUnitario,
} from "./interno";
import { exigirMismaMoneda } from "./moneda";

/** A quién va el centavo cuando dos partes tienen el mismo resto: al primero de la lista (`ORDEN`, el de siempre) o al de mayor peso y, entre iguales, al primero. */
type DesempateDeRestos = "ORDEN" | "MAYOR_IMPORTE";

/**
 * Reparte `total` entre los pesos con el método de los restos mayores: cada parte es el piso o el
 * techo (en centavos) de su parte exacta, las partes suman exactamente `total` y, ante un empate de
 * restos, gana el que está primero en la lista (ADR-006). Con `desempate: "MAYOR_IMPORTE"` (DEC-COM-218) ante un empate de restos gana
 * primero el de mayor peso (el de mayor importe) y recién entre pesos iguales el que está primero: quien llama pasa la lista en su orden fijo.
 * Los combos la usan (DEC-COM-288); lo fiscal y el ticket, no (DEC-COM-219).
 *
 * Supuestos de v1: el total no es negativo; con todos los pesos en cero y un total distinto de cero
 * es `PESOS_INVALIDOS`; con total cero devuelve ceros.
 */
export function prorratear(
  total: Importe,
  pesos: readonly MontoExacto[],
  opciones: Readonly<{ desempate?: DesempateDeRestos }> = {},
): Importe[] {
  if (total.unidades < 0n) {
    throw new ErrorDeValor("FUERA_DE_RANGO", "prorrateo: el total no puede ser negativo");
  }
  for (const peso of pesos) {
    exigirMismaMoneda(total.moneda, peso.moneda);
    exigirPesoNoNegativo(peso, "prorrateo");
  }

  const partes = repartirPorRestosMayores(total.unidades, pesos, "prorrateo", opciones.desempate);
  return partes.map((unidades) => crearImporte(total.moneda, unidades));
}

/**
 * Reparte un precio unitario (micro-pesos, escala 6) entre los pesos con el mismo método de los
 * restos mayores que `prorratear`: cada parte es el piso o el techo (en micro-pesos) de su parte
 * exacta, las partes suman exactamente `total` y, ante un empate de restos, gana el que está
 * primero en la lista. Sirve para repartir el precio de un combo entre sus componentes sin perder
 * ni inventar un micro-peso.
 *
 * Supuestos de v1: los pesos están todos en la misma moneda (`MONEDA_DISTINTA` si no); con todos
 * los pesos en cero (o sin pesos) y un total distinto de cero es `PESOS_INVALIDOS`; con total cero
 * devuelve ceros; un peso en cero recibe cero si hay otros pesos.
 */
export function repartirPrecioUnitario(
  total: PrecioUnitario,
  pesos: readonly MontoExacto[],
): PrecioUnitario[] {
  if (new Set(pesos.map((p) => p.moneda)).size > 1) {
    throw new ErrorDeValor("MONEDA_DISTINTA", "reparto de precio: pesos en monedas distintas");
  }
  for (const peso of pesos) exigirPesoNoNegativo(peso, "reparto de precio");
  return repartirPorRestosMayores(total.unidades, pesos, "reparto de precio", undefined).map(
    crearPrecioUnitario,
  );
}

function exigirPesoNoNegativo(peso: MontoExacto, contexto: string): void {
  if (peso.numerador < 0n) throw new ErrorDeValor("PESOS_INVALIDOS", `${contexto}: peso negativo`);
}

/** Los pesos llevados a enteros con un denominador común, y su suma. */
function pesosEnteros(pesos: readonly MontoExacto[]): { enteros: bigint[]; suma: bigint } {
  const denominadorComun = pesos.reduce((acumulado, p) => mcm(acumulado, p.denominador), 1n);
  const enteros = pesos.map((p) => p.numerador * (denominadorComun / p.denominador));
  return { enteros, suma: enteros.reduce((acumulado, p) => acumulado + p, 0n) };
}

/**
 * Reparte `total` entre los pesos con la regla del SOBRANTE AL PRIMERO: cada parte es el piso (en centavos enteros) de su parte exacta y TODO el
 * sobrante del redondeo (puede ser más de un centavo) va al primero de la lista con peso positivo. Las partes suman exactamente `total`. Con pesos
 * iguales da lo mismo que `prorratear` (10,00 en tres = 3,34 / 3,33 / 3,33). Es la regla que el dueño confirmó el 21/11/2026 para repartir entre
 * sucursales (los centros de costo del libro de saldos); `prorratear`, con restos mayores, sigue siendo la de fiscal, ventas y combos.
 *
 * Mismos supuestos que `prorratear`: el total no es negativo; con todos los pesos en cero y un total distinto de cero es `PESOS_INVALIDOS`.
 */
export function prorratearConSobranteAlPrimero(
  total: Importe,
  pesos: readonly MontoExacto[],
): Importe[] {
  if (total.unidades < 0n) {
    throw new ErrorDeValor("FUERA_DE_RANGO", "prorrateo: el total no puede ser negativo");
  }
  for (const peso of pesos) {
    exigirMismaMoneda(total.moneda, peso.moneda);
    exigirPesoNoNegativo(peso, "prorrateo");
  }
  const { enteros, suma } = pesosEnteros(pesos);
  if (suma === 0n) {
    if (total.unidades !== 0n) {
      throw new ErrorDeValor("PESOS_INVALIDOS", "prorrateo: los pesos no suman nada");
    }
    return pesos.map(() => crearImporte(total.moneda, 0n));
  }
  const pisos = enteros.map((peso) => (total.unidades * peso) / suma);
  const sobrante = total.unidades - pisos.reduce((acumulado, p) => acumulado + p, 0n);
  const primero = enteros.findIndex((peso) => peso > 0n);
  return pisos.map((piso, i) => crearImporte(total.moneda, i === primero ? piso + sobrante : piso));
}

/**
 * Núcleo común de `prorratear` y `repartirPrecioUnitario`: reparte `total` (unidades enteras, no
 * negativo) en partes enteras proporcionales a los pesos, por restos mayores. Los pesos ya vienen
 * validados (no negativos, de una sola moneda); `contexto` encabeza el mensaje de `PESOS_INVALIDOS`.
 */
function repartirPorRestosMayores(
  total: bigint,
  pesos: readonly MontoExacto[],
  contexto: string,
  desempate?: DesempateDeRestos,
): bigint[] {
  const { enteros, suma } = pesosEnteros(pesos);

  if (suma === 0n) {
    if (total !== 0n) {
      throw new ErrorDeValor("PESOS_INVALIDOS", `${contexto}: los pesos no suman nada`);
    }
    return pesos.map(() => 0n);
  }

  const partes = enteros.map((peso, posicion) => ({
    posicion,
    peso: desempate === "MAYOR_IMPORTE" ? peso : 0n,
    piso: (total * peso) / suma,
    resto: (total * peso) % suma,
  }));
  const extra = new Set<number>();
  for (
    let faltan = total - partes.reduce((acumulado, p) => acumulado + p.piso, 0n);
    faltan > 0n;
    faltan -= 1n
  ) {
    extra.add(indiceDelMayorResto(partes, extra));
  }

  return partes.map((parte) => parte.piso + (extra.has(parte.posicion) ? 1n : 0n));
}

/** El mayor resto que aún no recibió un centavo; ante un empate gana el de mayor `peso` (cero en todos si el desempate es por orden) y, entre iguales, el que está primero. */
function indiceDelMayorResto(
  partes: readonly { posicion: number; peso: bigint; resto: bigint }[],
  elegidos: ReadonlySet<number>,
): number {
  const candidatas = partes.filter((parte) => !elegidos.has(parte.posicion));
  return candidatas.reduce((mejor, parte) =>
    parte.resto > mejor.resto || (parte.resto === mejor.resto && parte.peso > mejor.peso)
      ? parte
      : mejor,
  ).posicion;
}
