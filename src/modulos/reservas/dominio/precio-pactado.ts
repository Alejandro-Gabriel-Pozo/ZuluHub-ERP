import {
  importeATexto,
  importeCero,
  importeDesdeTexto,
  restar,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { nochesDe } from "../../../primitivas/tiempo/noches";
import { repartirEnNoches } from "../../../primitivas/tiempo/repartir-en-noches";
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

export type NocheConImporte = Readonly<{ noche: FechaCivil; importe: string }>;

/**
 * El total escrito a mano repartido entre las noches sin precio: partes iguales y el resto de centavos en la última (D-30: 100,00 en 3 noches = 33,33 + 33,33 + 33,34). Si alguna noche queda en
 * cero (una cortesía, o un total menor que la cantidad de noches en centavos) exige motivo: ninguna noche es gratis sin explicación.
 */
export function repartirElTotal(
  total: unknown,
  noches: readonly FechaCivil[],
  conMotivo: boolean,
): Resultado<readonly NocheConImporte[], "IMPORTE_INVALIDO" | "CORTESIA_SIN_MOTIVO"> {
  const canonico = importePactadoDeLaEstadia(total);
  if (!canonico.ok || canonico.valor === null) return err("IMPORTE_INVALIDO");
  const partes = repartirEnNoches(importeDesdeTexto(ARS, canonico.valor), noches.length);
  // Sin noches o con un total negativo: la forma del importe ya descartó el signo y quien llama no reparte sobre cero noches.
  if (!partes.ok) return err("IMPORTE_INVALIDO");
  const reparto = noches.map((noche, i) => ({
    noche,
    importe: importeATexto(partes.valor[i] as (typeof partes.valor)[number]),
  }));
  if (!conMotivo && reparto.some((r) => esCero(r.importe))) return err("CORTESIA_SIN_MOTIVO");
  return ok(reparto);
}

/** ¿El importe (texto decimal) es cero? */
export function esCero(importe: string): boolean {
  return importeDesdeTexto(ARS, importe).unidades === 0n;
}

/** El importe de UN renglón escrito a mano: obligatorio, en su forma canónica de dos decimales; en cero exige motivo. */
export function importeDeRenglon(
  valor: unknown,
  conMotivo: boolean,
): Resultado<string, "IMPORTE_INVALIDO" | "CORTESIA_SIN_MOTIVO"> {
  const canonico = importePactadoDeLaEstadia(valor);
  if (!canonico.ok || canonico.valor === null) return err("IMPORTE_INVALIDO");
  if (!conMotivo && esCero(canonico.valor)) return err("CORTESIA_SIN_MOTIVO");
  return ok(canonico.valor);
}

/**
 * ¿La noche se puede pasar a la cuenta hoy? Solo las que una salida anticipada ya no puede sacar: las anteriores a hoy y la de la entrada (salir el mismo día cuenta esa noche). Así una
 * noche pasada a la cuenta nunca desaparece. `hoy` es el día civil de Argentina.
 */
export function laNocheSePuedePasar(noche: string, hoy: string, entrada: string): boolean {
  return noche < hoy || noche <= entrada;
}

/** El importe de un cargo inverso: el mismo, con el signo cambiado (texto decimal). */
export function importeInverso(importe: string): string {
  return importeATexto(restar(importeCero(ARS), importeDesdeTexto(ARS, importe)));
}
