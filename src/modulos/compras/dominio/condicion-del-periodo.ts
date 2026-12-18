import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { DESFASE_DE_ARGENTINA_EN_MS } from "../../../primitivas/tiempo/instante-en-argentina";
import type { CondicionDeIvaDeLaEmpresa } from "./comprobante";
import { periodoDeLaFecha } from "./periodo";
import { motivoDeAnulacionDesdeTexto } from "./registrar-compra";

/**
 * El control de la condición de IVA (COM-03b, decisión del dueño del 05/12/2026; NV contador). El crédito fiscal de un comprobante A se calcula con la condición de la empresa A LA FECHA DEL COMPROBANTE; si esa condición es distinta de la
 * del período donde se imputa, no se imputa en silencio: el servidor pide un motivo y el comprobante queda en la lista de control. Una sola regla para los tres caminos (factura, gasto y nota). Puro: sin reloj ni azar.
 *
 * Fechas en hora de Argentina (UTC-3, sin horario de verano): la condición «a la fecha» es la vigente al FIN del día del comprobante; la «del período», la vigente al FIN del mes del período (una condición cambiada a mitad de mes rige para
 * todo ese mes).
 */
const MS_DE_UN_DIA = 24 * 60 * 60 * 1000;

const instanteDeInicio = (anio: number, mes: number, dia: number): number =>
  Date.UTC(anio, mes - 1, dia) + DESFASE_DE_ARGENTINA_EN_MS; // las 00:00 de Argentina son las 03:00 UTC del mismo día

/** El último milisegundo (23:59:59.999, hora de Argentina) del día civil `AAAA-MM-DD`. */
export function finDelDiaEnArgentina(fecha: string): Date {
  const [anio, mes, dia] = fecha.split("-").map(Number) as [number, number, number];
  return new Date(instanteDeInicio(anio, mes, dia) + MS_DE_UN_DIA - 1);
}

/** El último milisegundo (23:59:59.999, hora de Argentina) del mes de una fecha civil `AAAA-MM-DD` (el período `AAAA-MM-01` o cualquier día del mes). */
export function finDelMesEnArgentina(fecha: string): Date {
  const [anio, mes] = fecha.split("-").map(Number) as [number, number];
  return new Date(instanteDeInicio(mes === 12 ? anio + 1 : anio, mes === 12 ? 1 : mes + 1, 1) - 1);
}

/** El mes de IVA al que se imputa un comprobante: el período elegido o, sin él, el mes de la fecha del comprobante (primer día del mes, `AAAA-MM-01`). */
export const periodoDeImputacion = (fecha: string, periodo: string | null): string =>
  periodo ?? periodoDeLaFecha(fecha);

/** Un instante como fecha civil de Argentina para mostrar (`dd/mm/aaaa`, UTC-3: 02:59 UTC es todavía el día anterior). La arma el servidor; la pantalla no calcula fechas. */
export function fechaParaMostrarEnArgentina(instante: Date): string {
  const local = new Date(instante.getTime() - DESFASE_DE_ARGENTINA_EN_MS);
  const dos = (n: number): string => String(n).padStart(2, "0");
  return `${dos(local.getUTCDate())}/${dos(local.getUTCMonth() + 1)}/${String(local.getUTCFullYear()).padStart(4, "0")}`;
}

export type EstadoDeLaCondicion = "IGUAL" | "DISTINTA";

/**
 * `IGUAL` solo si las dos condiciones se pudieron determinar y son la misma. Si la del período no se puede determinar, o difiere, es `DISTINTA` (falla cerrado: se pide motivo). La condición a la fecha no determinable
 * es otro error y no llega acá.
 */
export function evaluarCondicionDelPeriodo(
  condicionALaFecha: CondicionDeIvaDeLaEmpresa | null,
  condicionDelPeriodo: CondicionDeIvaDeLaEmpresa | null,
): EstadoDeLaCondicion {
  return condicionALaFecha !== null && condicionALaFecha === condicionDelPeriodo
    ? "IGUAL"
    : "DISTINTA";
}

/**
 * Lee el motivo que trae el pedido: ausente, `null` o vacío es «no vino» (`null`); lo demás tiene que ser un motivo válido (el mismo de todos los motivos del módulo: una línea, de 1 a 500 caracteres, con una letra) o es inválido (`undefined`).
 */
export function leerMotivoDeCondicion(valor: unknown): string | null | undefined {
  if (valor === undefined || valor === null || valor === "") return null;
  const motivo = motivoDeAnulacionDesdeTexto(valor);
  return motivo.ok ? motivo.valor : undefined;
}

export type ErrorDelControlDeCondicion =
  "MOTIVO_DE_CONDICION_REQUERIDO" | "MOTIVO_DE_CONDICION_NO_CORRESPONDE";

/**
 * Lo que decide el control con el estado y el motivo del pedido: con diferencia se exige motivo; sin diferencia, un motivo que viene se rechaza (sin motivos de adorno). Devuelve el motivo a guardar (`null` si no hubo diferencia).
 */
export function resolverElControl(
  estado: EstadoDeLaCondicion,
  motivo: string | null,
): Resultado<string | null, ErrorDelControlDeCondicion> {
  if (estado === "DISTINTA") {
    return motivo === null ? err("MOTIVO_DE_CONDICION_REQUERIDO") : ok(motivo);
  }
  return motivo === null ? ok(null) : err("MOTIVO_DE_CONDICION_NO_CORRESPONDE");
}
