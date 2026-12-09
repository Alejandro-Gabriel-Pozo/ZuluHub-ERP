import { fechaCivilDesdeTexto } from "../../../../primitivas/tiempo/fecha-civil";

/**
 * Cómo se leen los valores de un reporte de ARCA: importes, fechas, enteros y moneda. UNA sola función por cosa, para los dos formatos (candidata de «Repetición encontrada» del brief §4: acá nace una sola
 * vez). Todo es TEXTO exacto → entero: nunca `Number` ni `parseFloat` (ADR-006); lo que no se entiende devuelve `null` y la fila va a «Con problemas», no se adivina.
 * - CSV: coma decimal; el punto solo puede ser separador de miles y en grupos de tres (`1.234,56`; `1.234` es mil doscientos treinta y cuatro, nunca 1,234).
 * - Excel: un número de celda llega en forma canónica (`1234.56`, punto decimal) y un texto puede traer coma (`1.234,56`). Un `1.234` sin coma es AMBIGUO (¿mil o uno con tres decimales?) y se rechaza.
 * Hasta dos decimales (centavos): más es un dato que no es de pesos y no se redondea. Sin notación científica, sin `+`, sin espacios.
 */

export type FormatoDeArchivo = "CSV" | "EXCEL";

const MAXIMO_EN_CENTAVOS = 10n ** 18n - 1n;
const CON_COMA =
  /^(?<signo>-?)(?<entera>0|[1-9]\d*|[1-9]\d{0,2}(?:\.\d{3})+)(?:,(?<fraccion>\d{1,2}))?$/;
const CANONICO = /^(?<signo>-?)(?<entera>0|[1-9]\d*)(?:\.(?<fraccion>\d{1,2}))?$/;

/** El importe del texto, en centavos con signo, o `null` si no es un importe de ARCA bien formado para ese formato. */
export function centavosDeArca(texto: string, formato: FormatoDeArchivo): bigint | null {
  const grupos =
    formato === "CSV"
      ? CON_COMA.exec(texto)?.groups
      : (texto.includes(",") ? CON_COMA.exec(texto) : CANONICO.exec(texto))?.groups;
  if (grupos === undefined) return null;
  const entera = (grupos["entera"] ?? "").replaceAll(".", "");
  const fraccion = (grupos["fraccion"] ?? "").padEnd(2, "0");
  const centavos = BigInt(entera + fraccion);
  if (centavos > MAXIMO_EN_CENTAVOS) return null;
  return grupos["signo"] === "-" ? -centavos : centavos;
}

/** El tipo de cambio: vale 1 con cualquier escala (`1`, `1,00`, `1.000000`) y cualquier otro valor no. `null` si no es un decimal. */
export function esTipoDeCambioUno(texto: string): boolean | null {
  const m = /^(\d+)(?:[.,](\d+))?$/.exec(texto);
  if (m === null) return null;
  return BigInt(m[1] ?? "0") === 1n && /^0*$/.test(m[2] ?? "");
}

/** La fecha civil `AAAA-MM-DD` del texto, o `null` si no existe en el calendario. El CSV trae ISO y el Excel `dd/mm/aaaa`: las dos terminan en la misma fecha, sin zona horaria (es la fecha del papel). */
export function fechaDeArca(texto: string, formato: FormatoDeArchivo): string | null {
  let iso: string;
  if (formato === "CSV") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return null;
    iso = texto;
  } else {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto);
    if (m === null) return null;
    iso = `${m[3] ?? ""}-${m[2] ?? ""}-${m[1] ?? ""}`;
  }
  const fecha = fechaCivilDesdeTexto(iso);
  return fecha.ok ? fecha.valor : null;
}

/** Un entero positivo sin ceros de más (`1`..`maximo`), o `null`. */
export function enteroDeArca(texto: string, maximo: number): number | null {
  if (!/^0*[1-9]\d*$/.test(texto)) return null;
  const n = BigInt(texto);
  return n <= BigInt(maximo) ? Number(n) : null;
}

/** ¿Es la moneda de pesos? El Excel y el CSV de ARCA traen «$»; «PES» es el código de ARCA para lo mismo. Cualquier otra, no se convierte. */
export function esMonedaPesos(texto: string): boolean {
  return texto === "$" || texto === "PES";
}
