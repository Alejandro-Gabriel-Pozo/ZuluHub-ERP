import {
  importeCero,
  importeDesdeTexto,
  sumar,
  type Importe,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { exactoDeImporte, type MontoExacto } from "../../../primitivas/dinero/monto-exacto";
import { prorratear, prorratearConSobranteAlPrimero } from "../../../primitivas/dinero/prorrateo";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";

/**
 * EL REPARTO DE UN GASTO ENTRE SUCURSALES (Compras, tramo GS-1; decisión del dueño del 03/12/2026: porcentaje a mano, suma 100 %, la factura es UNA y solo se reparte su imputación).
 * Cada concepto del comprobante (el neto de cada alícuota, el IVA de cada alícuota, el no gravado, el exento y cada percepción) se reparte POR SEPARADO entre las sucursales. Este archivo solo arma los pesos (los porcentajes) y el orden;
 * no redondea por su cuenta. Así neto e IVA por sucursal salen al centavo y suman el comprobante, y el cargo de cada sucursal es la suma de sus conceptos.
 * La REGLA de los centavos es la que el gasto (o su ajuste) tiene guardada (`ReglaDeReparto`): lo nuevo va al mayor resto, si empatan al de mayor importe y si siguen al orden fijo (DEC-COM-218); lo registrado antes sigue con todo el
 * sobrante al primero del orden fijo y no se recalcula. Sin indicarla se usa la anterior: solo sirve para validar y normalizar (sin conceptos); quien calcula importes la pasa siempre.
 * Ejemplo (regla anterior): neto $ 100,01 con 33,33 / 33,33 / 33,34 % → $ 33,34 / $ 33,33 / $ 33,34; IVA $ 21,00 → $ 7,01 / $ 6,99 / $ 7,00 (el diseño §2.3 decía «la última absorbe»: Padre lo corrigió a esta regla, 03/12/2026).
 *
 * Orden fijo de las sucursales: por id ascendente y «sin sucursal» (`null`, administración central) al final: el mismo de `compararCentros` del libro (compras no importa `saldos_de_partes`, L1; una prueba de
 * arquitectura compara las dos). Los porcentajes son texto decimal de hasta dos decimales, mayores que cero, sin repetir sucursal, y suman EXACTO 100,00 (la base lo exige otra vez: `0129`).
 * Pura: sin reloj ni azar. No toca el libro ni el IVA: solo calcula la imputación.
 */

/** La regla de centavos con que se reparte un gasto: es la que quedó guardada con él (columna `regla_de_reparto`). */
export type ReglaDeReparto = 1 | 2;
export const REGLA_ANTERIOR = 1 satisfies ReglaDeReparto;
export const REGLA_VIGENTE = 2 satisfies ReglaDeReparto;

/** La regla guardada; un valor que no se conoce no se reparte (falla cerrado). */
export function reglaDeRepartoDesde(valor: unknown): ReglaDeReparto {
  if (valor === REGLA_ANTERIOR || valor === REGLA_VIGENTE) return valor;
  throw new RangeError("regla de reparto desconocida");
}

/** Reparte un importe entre los pesos según la regla. Los pesos van en el orden fijo. */
export function repartirSegunRegla(
  importe: Importe,
  pesos: readonly MontoExacto[],
  regla: ReglaDeReparto,
): readonly Importe[] {
  return regla === REGLA_VIGENTE
    ? prorratear(importe, pesos, { desempate: "MAYOR_IMPORTE" })
    : prorratearConSobranteAlPrimero(importe, pesos);
}

export type ImputacionPedida = Readonly<{
  /** `null` = «sin sucursal» (administración central). */
  sucursalId: string | null;
  /** Texto decimal de hasta dos decimales: `"60"`, `"33.33"`. */
  porcentaje: string;
}>;

export type ConceptoDelGasto = Readonly<{
  /** Cómo se llama el concepto en el comprobante (`"neto:21"`, `"iva:21"`, `"no_gravado"`, `"percepcion:1"`); no se repite. */
  concepto: string;
  importe: Importe;
}>;

export type PartePorSucursal = Readonly<{
  sucursalId: string | null;
  /** El porcentaje normalizado a dos decimales (`"60.00"`). */
  porcentaje: string;
  /** Lo que le toca de cada concepto. */
  conceptos: Readonly<Record<string, Importe>>;
  /** La suma de sus conceptos: lo que esa sucursal carga. */
  total: Importe;
}>;

/** La parte de una sucursal mientras se arma (se completa concepto por concepto); al salir es una `PartePorSucursal`. */
type ParteEnArmado = {
  sucursalId: string | null;
  porcentaje: string;
  conceptos: Record<string, Importe>;
  total: Importe;
};

export type ErrorDeRepartoDelGasto = "IMPUTACION_INVALIDA" | "CONCEPTOS_INVALIDOS";

/** Hasta dos decimales, de 0,01 a 100,00. */
const FORMA_DEL_PORCENTAJE = /^(?:100(?:\.00?)?|[0-9]{1,2}(?:\.[0-9]{1,2})?)$/;
const CENTESIMAS_DEL_TOTAL = 10_000n;

const centesimasDe = (porcentaje: string): bigint | null => {
  if (!FORMA_DEL_PORCENTAJE.test(porcentaje)) return null;
  // Stryker disable next-line StringLiteral: equivalente; `split` siempre devuelve al menos un elemento, así que el valor por defecto de la parte entera nunca se usa (el tipo lo pide por `noUncheckedIndexedAccess`).
  const [entero = "0", decimales = ""] = porcentaje.split(".");
  const valor = BigInt(entero) * 100n + BigInt(decimales.padEnd(2, "0"));
  return valor > 0n ? valor : null;
};

const textoDeCentesimas = (centesimas: bigint): string =>
  `${centesimas / 100n}.${String(centesimas % 100n).padStart(2, "0")}`;

/** El orden fijo: por sucursal ascendente; «sin sucursal» al final. */
const comparar = (a: string | null, b: string | null): number => {
  // Stryker disable next-line ConditionalExpression: equivalente; las sucursales de las imputaciones no se repiten (se rechazan antes), así que `comparar` nunca recibe dos iguales.
  if (a === b) return 0;
  // Stryker disable next-line ConditionalExpression: equivalente; sin esta guarda, `null < texto` también da «falso» y el resultado es el mismo 1.
  if (a === null) return 1;
  if (b === null) return -1;
  // Stryker disable next-line EqualityOperator: equivalente; nunca hay empate (las sucursales no se repiten), así que `<` y `<=` ordenan igual.
  return a < b ? -1 : 1;
};

/**
 * Un importe repartido por porcentaje («repartir en rubros por porcentaje», A-117 y DEC-COM-277): los mismos porcentajes permitidos que la imputación por sucursal (texto de hasta dos decimales, mayores que cero, que suman
 * EXACTO 100,00) y la regla de centavos vigente (mayor resto; si empatan, mayor importe; si siguen, el orden recibido). Devuelve las partes en el mismo orden, que suman el importe al centavo; `null` si los porcentajes no valen.
 */
export function repartirPorPorcentaje(
  importe: Importe,
  porcentajes: readonly string[],
): readonly Importe[] | null {
  const centesimas: bigint[] = [];
  for (const porcentaje of porcentajes) {
    const valor = centesimasDe(porcentaje);
    if (valor === null) return null;
    centesimas.push(valor);
  }
  if (centesimas.reduce((suma, c) => suma + c, 0n) !== CENTESIMAS_DEL_TOTAL) return null;
  return repartirSegunRegla(
    importe,
    centesimas.map((c) => exactoDeImporte(importeDesdeTexto(ARS, textoDeCentesimas(c)))),
    REGLA_VIGENTE,
  );
}

export function repartoDelGasto(
  conceptos: readonly ConceptoDelGasto[],
  imputaciones: readonly ImputacionPedida[],
  regla: ReglaDeReparto = REGLA_ANTERIOR,
): Resultado<readonly PartePorSucursal[], ErrorDeRepartoDelGasto> {
  if (new Set(conceptos.map((c) => c.concepto)).size !== conceptos.length) {
    return err("CONCEPTOS_INVALIDOS");
  }
  if (conceptos.some((c) => c.importe.unidades < 0n)) {
    return err("CONCEPTOS_INVALIDOS");
  }
  // Stryker disable next-line ConditionalExpression: equivalente; con la lista vacía la suma de porcentajes (cero) no da 100 y el mismo error sale más abajo.
  if (imputaciones.length === 0) return err("IMPUTACION_INVALIDA");
  if (new Set(imputaciones.map((i) => i.sucursalId)).size !== imputaciones.length) {
    return err("IMPUTACION_INVALIDA");
  }
  const leidas: { sucursalId: string | null; centesimas: bigint }[] = [];
  for (const imputacion of imputaciones) {
    const centesimas = centesimasDe(imputacion.porcentaje);
    if (centesimas === null) return err("IMPUTACION_INVALIDA");
    leidas.push({ sucursalId: imputacion.sucursalId, centesimas });
  }
  if (leidas.reduce((suma, i) => suma + i.centesimas, 0n) !== CENTESIMAS_DEL_TOTAL) {
    return err("IMPUTACION_INVALIDA");
  }
  const ordenadas = [...leidas].sort((a, b) => comparar(a.sucursalId, b.sucursalId));
  const partes: ParteEnArmado[] = ordenadas.map((i) => ({
    sucursalId: i.sucursalId,
    porcentaje: textoDeCentesimas(i.centesimas),
    conceptos: {},
    total: importeCero(ARS),
  }));
  // El porcentaje, con sus dos decimales, es un peso exacto: se lo lleva a un `Importe` (que también tiene dos decimales) y de ahí a `MontoExacto`, sin armar valores a mano.
  const pesos = partes.map((p) => exactoDeImporte(importeDesdeTexto(ARS, p.porcentaje)));
  for (const { concepto, importe } of conceptos) {
    const repartido = repartirSegunRegla(importe, pesos, regla);
    repartido.forEach((parte, indice) => {
      const destino = partes[indice];
      if (destino === undefined)
        throw new RangeError("el reparto no tiene la forma de la imputación");
      destino.conceptos[concepto] = parte;
      destino.total = sumar(destino.total, parte);
    });
  }
  return ok(partes);
}
