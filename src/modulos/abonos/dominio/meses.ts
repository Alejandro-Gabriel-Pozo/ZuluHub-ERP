import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import {
  mesAnterior,
  mesCalendarioDesdeTexto,
  mesSiguiente,
  type ErrorDeMesCalendario,
  type MesCalendario,
} from "../../../primitivas/tiempo/mes-calendario";

/**
 * Qué meses cobra un abono y cuándo vence cada cuota. Puro: la fecha «de hoy» es la civil de Argentina y la pone quien llama (acá no hay reloj).
 * SUPUESTOS (DEC-RES-193, hoja del dueño): mes calendario; el mes del alta se paga entero; la baja corta desde el mes siguiente; vence el día 10. Chequeo: `meses.test.ts`.
 */
export type VigenciaDeAbono = Readonly<{
  desdeMes: MesCalendario;
  /** El último mes que se cobra; `null` = sigue. Anterior a `desdeMes` = no cobra ninguno. */
  hastaMes: MesCalendario | null;
}>;

const DIA_DE_VENCIMIENTO = "10";

export const mesDe = (fecha: FechaCivil): Resultado<MesCalendario, ErrorDeMesCalendario> =>
  mesCalendarioDesdeTexto(fecha.slice(0, 7));

/** ¿Ese mes lleva cuota? `AAAA-MM` se ordena como texto. */
export const cobraElMes = (abono: VigenciaDeAbono, mes: MesCalendario): boolean =>
  abono.desdeMes <= mes && (abono.hastaMes === null || mes <= abono.hastaMes);

/** Hasta cuántos meses adelante se puede empezar a cobrar. */
const MESES_DE_ANTICIPACION = 12;

/** ¿Un abono que se carga `hoy` puede empezar ese mes? Desde el mes en curso (no nace con meses atrasados) hasta un año adelante. */
export function puedeEmpezarEn(desdeMes: MesCalendario, hoy: FechaCivil): boolean {
  const actual = mesDe(hoy);
  if (!actual.ok || desdeMes < actual.valor) return false;
  let ultimo = actual.valor;
  for (let i = 0; i < MESES_DE_ANTICIPACION; i += 1) {
    const siguiente = mesSiguiente(ultimo);
    if (!siguiente.ok) break;
    ultimo = siguiente.valor;
  }
  return desdeMes <= ultimo;
}

/** El último mes a cobrar si se da de baja `hoy`: el mes en curso; un abono que todavía no empezó no cobra ninguno. */
export function ultimoMesAlDarDeBaja(
  desdeMes: MesCalendario,
  hoy: FechaCivil,
): Resultado<MesCalendario, ErrorDeMesCalendario> {
  const actual = mesDe(hoy);
  if (!actual.ok) return err(actual.error);
  return actual.valor < desdeMes ? mesAnterior(desdeMes) : ok(actual.valor);
}

export const vencimientoDeLaCuota = (mes: MesCalendario): FechaCivil =>
  `${mes}-${DIA_DE_VENCIMIENTO}` as FechaCivil;
