import {
  importeATexto,
  importeCero,
  importeDesdeTexto,
  restar,
  sumar,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { nochesDe } from "../../../primitivas/tiempo/noches";
import { repartirEnNoches } from "../../../primitivas/tiempo/repartir-en-noches";
import type { ClaveDeRenglon } from "../../tarifas/publico";
import { importePactadoDeLaEstadia } from "./estadias";

/**
 * Las reglas puras del precio PACTADO por noche (tramo T3 de Reservas). Sin reloj, sin azar y sin I/O. El dinero es texto decimal en pesos (ADR-006) y se calcula en centavos enteros.
 */

/** Las noches de la estadía `[entrada, salida)` que todavía no tienen ningún renglón vigente, en orden. */
export function nochesSinPrecio(
  entrada: FechaCivil,
  salida: FechaCivil,
  conPrecio: readonly string[],
): readonly FechaCivil[] {
  const todas = nochesDe({ entrada, salida });
  if (!todas.ok) return [];
  const ya = new Set(conPrecio);
  return todas.valor.filter((noche) => !ya.has(noche));
}

/** Los renglones cuya noche queda fuera de `[entrada, salida)` (al reprogramar o salir antes). */
export function renglonesFueraDeLasNoches<T extends Readonly<{ noche: string }>>(
  renglones: readonly T[],
  entrada: string,
  salida: string,
): readonly T[] {
  return renglones.filter((r) => r.noche < entrada || r.noche >= salida);
}

export type NocheConImporte = Readonly<{
  noche: FechaCivil;
  importe: string;
  motivoDeCortesia: string | null;
}>;

/**
 * El total escrito a mano repartido entre las noches sin precio: partes iguales y el resto de centavos en la última (D-30: 100,00 en 3 noches = 33,33 + 33,33 + 33,34). Si alguna noche queda en
 * cero es una CORTESÍA y exige motivo; el motivo queda solo en esas noches. Un motivo sin ninguna noche en cero se rechaza (un descuento no es una cortesía).
 */
export function repartirElTotal(
  total: unknown,
  noches: readonly FechaCivil[],
  motivoDeCortesia: string | null,
): Resultado<
  readonly NocheConImporte[],
  "IMPORTE_INVALIDO" | "CORTESIA_SIN_MOTIVO" | "MOTIVO_INVALIDO"
> {
  const canonico = importePactadoDeLaEstadia(total);
  if (!canonico.ok || canonico.valor === null) return err("IMPORTE_INVALIDO");
  const partes = repartirEnNoches(importeDesdeTexto(ARS, canonico.valor), noches.length);
  // Sin noches o con un total negativo: la forma del importe ya descartó el signo y quien llama no reparte sobre cero noches.
  if (!partes.ok) return err("IMPORTE_INVALIDO");
  const reparto = noches.map((noche, i) => {
    const importe = importeATexto(partes.valor[i] as (typeof partes.valor)[number]);
    return { noche, importe, motivoDeCortesia: esCero(importe) ? motivoDeCortesia : null };
  });
  const hayGratis = reparto.some((r) => esCero(r.importe));
  if (hayGratis && motivoDeCortesia === null) return err("CORTESIA_SIN_MOTIVO");
  if (!hayGratis && motivoDeCortesia !== null) return err("MOTIVO_INVALIDO");
  return ok(reparto);
}

/** ¿El importe (texto decimal) es cero? */
export function esCero(importe: string): boolean {
  return importeDesdeTexto(ARS, importe).unidades === 0n;
}

/** El importe de UN renglón escrito a mano: obligatorio, en su forma canónica de dos decimales; en cero (cortesía) exige motivo y con importe no lo admite. */
export function importeDeRenglon(
  valor: unknown,
  motivoDeCortesia: string | null,
): Resultado<string, "IMPORTE_INVALIDO" | "CORTESIA_SIN_MOTIVO" | "MOTIVO_INVALIDO"> {
  const canonico = importePactadoDeLaEstadia(valor);
  if (!canonico.ok || canonico.valor === null) return err("IMPORTE_INVALIDO");
  const gratis = esCero(canonico.valor);
  if (gratis && motivoDeCortesia === null) return err("CORTESIA_SIN_MOTIVO");
  if (!gratis && motivoDeCortesia !== null) return err("MOTIVO_INVALIDO");
  return ok(canonico.valor);
}

/**
 * ¿La noche se puede pasar a la cuenta hoy? Solo las que una salida anticipada ya no puede sacar: las anteriores a hoy y la de la entrada (salir el mismo día cuenta esa noche). Así una
 * noche pasada a la cuenta nunca desaparece. `hoy` es el día civil de Argentina. La noche NO DORMIDA se pasa recién con la estadía finalizada: en casa todavía puede volver a dormirse.
 */
export function laNocheSePuedePasar(
  noche: string,
  hoy: string,
  entrada: string,
  estado: Readonly<{ noDormida: boolean; finalizada: boolean }>,
): boolean {
  if (estado.noDormida) return estado.finalizada;
  return noche < hoy || noche <= entrada;
}

/** El importe de un cargo inverso: el mismo, con el signo cambiado (texto decimal). */
export function importeInverso(importe: string): string {
  return importeATexto(restar(importeCero(ARS), importeDesdeTexto(ARS, importe)));
}

/** Las claves de un concepto que la tarifa trae incluido: figura en la noche con importe 0 y no es una cortesía. */
const CLAVES_INCLUIDAS: readonly ClaveDeRenglon[] = ["INCLUIDO", "MENOR_INCLUIDO"];

export type RenglonParaCopiar = Readonly<{
  importe: string;
  clave: string | null;
  origen: "TARIFA" | "MANUAL" | "PACTADO";
  motivoDeCortesia: string | null;
}>;

const estaIncluido = (r: RenglonParaCopiar): boolean => CLAVES_INCLUIDAS.some((c) => c === r.clave);

/**
 * ¿La fila copiada conserva su origen TARIFA (con su tarifa y su valor)? Solo un concepto que la tarifa cobra 0 en ese tipo («si no se cobra, se carga 0», DEC-RES-069): un 0 sin motivo solo
 * vale si salió de la tarifa. El resto de la copia es PACTADO, así la noche copiada nunca queda entera como de tarifa y volver a copiarla se sigue comparando con la tarifa (DEC-RES-058).
 */
export function alCopiarSigueSiendoDeTarifa(r: RenglonParaCopiar): boolean {
  return (
    r.origen === "TARIFA" && esCero(r.importe) && r.motivoDeCortesia === null && !estaIncluido(r)
  );
}

/**
 * ¿El precio de una noche se puede copiar a otra? Tiene que tener algo cobrado, y lo que está en cero tiene que ser un concepto incluido o uno que la tarifa cobra 0: un cero de otra clase es
 * una cortesía (o no tiene precio) y no se copia.
 */
export function seCopiaElPrecioDeLaNoche(renglones: readonly RenglonParaCopiar[]): boolean {
  return (
    renglones.some((r) => !esCero(r.importe)) &&
    renglones.every((r) => !esCero(r.importe) || estaIncluido(r) || alCopiarSigueSiendoDeTarifa(r))
  );
}

/**
 * ¿Alguna noche queda en $ 0 sin que nadie haya dado la cortesía? Es decir: tiene renglones, todos en cero, y ninguno dice por qué. Una noche sin renglones es «sin precio», no una noche gratis.
 */
export function hayNocheGratisSinMotivo(
  renglones: readonly Readonly<{
    noche: string;
    importe: string;
    motivoDeCortesia: string | null;
  }>[],
): boolean {
  const conJustificacion = new Set(
    renglones.filter((r) => !esCero(r.importe) || r.motivoDeCortesia !== null).map((r) => r.noche),
  );
  return renglones.some((r) => !conJustificacion.has(r.noche));
}

/**
 * Las noches que la tarifa puede pactar: las que cobran algo. Una noche cuyo total es cero no se pacta a la tarifa (DEC-RES-090): queda sin precio y se regala solo con la cortesía, con su permiso y
 * su motivo. Un concepto en cero (un incluido) sigue valiendo si la noche cobra otro. Los importes de la tarifa nunca son negativos, así que «total cero» es «ningún concepto cobra».
 */
export function sinNochesEnCero<R extends Readonly<{ noche: string; importe: string }>>(
  renglones: readonly R[],
): readonly R[] {
  const cobran = new Set(renglones.filter((r) => !esCero(r.importe)).map((r) => r.noche));
  return renglones.filter((r) => cobran.has(r.noche));
}

/** La suma exacta de unos importes, como texto decimal de dos decimales; sin ninguno, «0.00». */
export function sumaDeImportes(importes: readonly string[]): string {
  return importeATexto(
    importes.reduce((a, i) => sumar(a, importeDesdeTexto(ARS, i)), importeCero(ARS)),
  );
}

/**
 * EL SALDO de una estadía: lo que ya está en su cuenta más las noches pactadas que todavía no se pasaron, menos lo cobrado. La única que lo calcula: pasar una noche no lo cambia. Puede quedar
 * negativo (a favor del huésped) si se baja un precio después de cobrar.
 */
export function saldoDeLaEstadia(
  enLaCuenta: string,
  sinPasar: readonly Readonly<{ importe: string }>[],
  cobrados: readonly string[] = [],
): string {
  const debe = sumaDeImportes([enLaCuenta, ...sinPasar.map((r) => r.importe)]);
  return importeATexto(
    restar(importeDesdeTexto(ARS, debe), importeDesdeTexto(ARS, sumaDeImportes(cobrados))),
  );
}

/** ¿Este cobro pasa lo que falta pagar? Cobrar exactamente el saldo se puede; con saldo cero o a favor, nada. */
export function superaElSaldo(saldo: string, importe: string): boolean {
  return restar(importeDesdeTexto(ARS, saldo), importeDesdeTexto(ARS, importe)).unidades < 0n;
}

export type TotalDeUnaNoche = Readonly<{ noche: string; total: string }>;

/** Lo que cobra cada noche, en orden de fecha. */
export function totalesPorNoche(
  renglones: readonly Readonly<{ noche: string; importe: string }>[],
): readonly TotalDeUnaNoche[] {
  return [...new Set(renglones.map((r) => r.noche))].sort().map((noche) => ({
    noche,
    total: sumaDeImportes(renglones.filter((r) => r.noche === noche).map((r) => r.importe)),
  }));
}

/** ¿Lo visto es exactamente lo que se va a guardar? Las mismas noches, cada una una vez y con el mismo importe (ambos en la forma canónica de dos decimales). */
export function mismasNoches(
  visto: readonly TotalDeUnaNoche[],
  actual: readonly TotalDeUnaNoche[],
): boolean {
  const porNoche = new Map(visto.map((v) => [v.noche, v.total]));
  return (
    visto.length === actual.length &&
    porNoche.size === visto.length &&
    actual.every((a) => porNoche.get(a.noche) === a.total)
  );
}

/** Lo que se vio, como llega de afuera: cada noche con una fecha real y su importe, que queda en la forma canónica. */
export function leerLoVisto(
  visto: unknown,
): Resultado<readonly TotalDeUnaNoche[], "IMPORTE_INVALIDO" | "FECHA_INVALIDA"> {
  if (!Array.isArray(visto)) return err("IMPORTE_INVALIDO");
  const salida: TotalDeUnaNoche[] = [];
  for (const { noche, total } of visto as readonly Readonly<{
    noche: unknown;
    total: unknown;
  }>[]) {
    if (typeof noche !== "string" || !fechaCivilDesdeTexto(noche).ok) return err("FECHA_INVALIDA");
    const importe = importePactadoDeLaEstadia(total);
    if (!importe.ok || importe.valor === null) return err("IMPORTE_INVALIDO");
    salida.push({ noche, total: importe.valor });
  }
  return ok(salida);
}

/** ¿La suma de unos importes es MENOR que la de otros? (el precio de una noche contra el de la tarifa). */
export function sumaMenorQue(importes: readonly string[], referencia: readonly string[]): boolean {
  const total = (lista: readonly string[]) =>
    importeDesdeTexto(ARS, sumaDeImportes(lista)).unidades;
  return total(importes) < total(referencia);
}
