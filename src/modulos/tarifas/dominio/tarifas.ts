import { FORMA_DEL_IMPORTE } from "../../../primitivas/dinero/forma-del-importe";
import { esVariacionValida } from "../../../primitivas/dinero/variacion-de-tarifa";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { diasEntre } from "../../../primitivas/tiempo/dias";
import { fechaCivilDesdeTexto, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import {
  MAXIMO_DE_NOCHES,
  type ClaveDeOcupacion,
  type CobroDeConcepto,
  type Cuando,
  type RolDeConcepto,
  type TipoDeRegla,
} from "./cotizar";

/**
 * Lo que se valida ANTES de escribir una tarifa (T2 de Reservas): las listas cerradas, los importes y los valores de regla en su forma canónica (la misma con la que la base los
 * devuelve: dos decimales, sin ceros a la izquierda; así un pedido repetido se reconoce) y las noches de un período. Las listas las copia la base en sus CHECK (0191) y la prueba de la
 * migración compara las dos.
 */

export const CLAVES_DE_OCUPACION = [
  "ADULTOS",
  "ADULTO",
  "ARMADO",
  "MENOR",
] as const satisfies readonly ClaveDeOcupacion[];
export const ROLES_DE_CONCEPTO = ["BASE", "ADICIONAL"] as const satisfies readonly RolDeConcepto[];
export const COBROS_DE_CONCEPTO = [
  "POR_ARMADO",
  "POR_CANTIDAD_DE_ADULTOS",
  "POR_PERSONA_ADULTA",
  "POR_MENOR",
] as const satisfies readonly CobroDeConcepto[];
export const CUANDOS = ["DIA_DE_SEMANA", "FERIADO"] as const satisfies readonly Cuando[];
export const TIPOS_DE_REGLA = [
  "PORCENTAJE",
  "SUMA_FIJA",
  "REEMPLAZO",
] as const satisfies readonly TipoDeRegla[];
/** Hoy una sola unidad de cobro (DEC-RES-050); las demás se agregan ampliando la lista y el CHECK. */
export const UNIDADES_DE_COBRO = ["UNIDAD_NOCHE"] as const;
export type UnidadDeCobro = (typeof UNIDADES_DE_COBRO)[number];
/** Las fechas que admite la base (0191, T11). */
const PRIMERA_FECHA = "2000-01-01";
const ULTIMA_FECHA = "2200-12-31";

const esDe = <T extends string>(lista: readonly T[], valor: unknown): valor is T =>
  typeof valor === "string" && (lista as readonly string[]).includes(valor);

export const esClaveDeOcupacion = (v: unknown): v is ClaveDeOcupacion =>
  esDe(CLAVES_DE_OCUPACION, v);
export const esRolDeConcepto = (v: unknown): v is RolDeConcepto => esDe(ROLES_DE_CONCEPTO, v);
export const esCobroDeConcepto = (v: unknown): v is CobroDeConcepto => esDe(COBROS_DE_CONCEPTO, v);
export const esCuando = (v: unknown): v is Cuando => esDe(CUANDOS, v);
export const esTipoDeRegla = (v: unknown): v is TipoDeRegla => esDe(TIPOS_DE_REGLA, v);
export const esUnidadDeCobro = (v: unknown): v is UnidadDeCobro => esDe(UNIDADES_DE_COBRO, v);

/** `dígitos[.dd]` con dos decimales siempre y sin ceros a la izquierda; conserva el signo. */
function canonico(signo: string, valor: string): string {
  // Stryker disable next-line StringLiteral: equivalente; `split` siempre devuelve al menos un elemento.
  const [enteros = "0", decimales = ""] = valor.split(".");
  const texto = `${enteros.replace(/^0+(?=[0-9])/, "")}.${decimales.padEnd(2, "0")}`;
  return texto === "0.00" ? texto : `${signo}${texto}`;
}

/** El importe de un valor o de un reemplazo: la forma del importe (sin signo, hasta 2 decimales, hasta 9 enteros), en su forma canónica. */
export function importeDeTarifa(valor: unknown): Resultado<string, "IMPORTE_INVALIDO"> {
  if (typeof valor !== "string" || !FORMA_DEL_IMPORTE.test(valor)) return err("IMPORTE_INVALIDO");
  return ok(canonico("", valor));
}

/** El valor de una regla según su tipo, en forma canónica: porcentaje de −100 a +1000; suma fija con signo, distinta de cero; reemplazo, un importe. */
export function valorDeRegla(
  tipo: TipoDeRegla,
  valor: unknown,
): Resultado<string, "VALOR_INVALIDO"> {
  if (typeof valor !== "string") return err("VALOR_INVALIDO");
  const negativo = valor.startsWith("-");
  const absoluto = negativo ? valor.slice(1) : valor;
  if (tipo === "PORCENTAJE") {
    if (!esVariacionValida(valor)) return err("VALOR_INVALIDO");
    return ok(canonico(negativo ? "-" : "", absoluto));
  }
  if (tipo === "REEMPLAZO" && negativo) return err("VALOR_INVALIDO");
  if (!FORMA_DEL_IMPORTE.test(absoluto)) return err("VALOR_INVALIDO");
  const texto = canonico(negativo ? "-" : "", absoluto);
  if (tipo === "SUMA_FIJA" && texto === "0.00") return err("VALOR_INVALIDO");
  return ok(texto);
}

/** Las noches de un período `[desde, hasta)`: fechas válidas entre 2000 y 2200 y de 1 a 366 noches. */
export function nochesDelPeriodo(
  desde: unknown,
  hasta: unknown,
): Resultado<Readonly<{ desde: FechaCivil; hasta: FechaCivil }>, "RANGO_DE_NOCHES_INVALIDO"> {
  if (typeof desde !== "string" || typeof hasta !== "string") {
    return err("RANGO_DE_NOCHES_INVALIDO");
  }
  const d = fechaCivilDesdeTexto(desde);
  const h = fechaCivilDesdeTexto(hasta);
  if (!d.ok || !h.ok) return err("RANGO_DE_NOCHES_INVALIDO");
  const noches = diasEntre(d.valor, h.valor);
  if (
    d.valor < PRIMERA_FECHA ||
    h.valor > ULTIMA_FECHA ||
    noches < 1 ||
    noches > MAXIMO_DE_NOCHES
  ) {
    return err("RANGO_DE_NOCHES_INVALIDO");
  }
  return ok({ desde: d.valor, hasta: h.valor });
}

/** Una fecha de feriado entre 2000 y 2200. */
export function fechaDeFeriado(valor: unknown): Resultado<FechaCivil, "FECHA_INVALIDA"> {
  if (typeof valor !== "string") return err("FECHA_INVALIDA");
  const f = fechaCivilDesdeTexto(valor);
  if (!f.ok || f.valor < PRIMERA_FECHA || f.valor > ULTIMA_FECHA) return err("FECHA_INVALIDA");
  return ok(f.valor);
}

/** Adultos de un valor o de una regla: entero de 1 a 99 (las cotas de la estadía, 0173). */
export function adultosValidos(valor: unknown): valor is number {
  return typeof valor === "number" && Number.isSafeInteger(valor) && valor >= 1 && valor <= 99;
}

/** Día de la semana ISO: 1 = lunes … 7 = domingo. */
export function diaDeSemanaValido(valor: unknown): valor is number {
  return typeof valor === "number" && Number.isSafeInteger(valor) && valor >= 1 && valor <= 7;
}
