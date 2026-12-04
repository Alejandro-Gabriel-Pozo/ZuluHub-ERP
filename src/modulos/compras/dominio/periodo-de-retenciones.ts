import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { diasEntre } from "../../../primitivas/tiempo/dias";
import { fechaCivilDesdeTexto, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { hoyEnArgentina } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";
import {
  mesCalendarioDesdeTexto,
  primerDia,
  ultimoDia,
} from "../../../primitivas/tiempo/mes-calendario";

/**
 * El período del listado «retenciones con datos incompletos» (Compras CP-2a-2; decisión S2 del dueño): el mes calendario de la FECHA DEL PAGO, con filtro desde/hasta en fechas civiles de Argentina. Sin filtro,
 * el mes en curso; con uno solo de los dos, el otro sale del mes de ese (el primer o el último día); el rango no pasa de 366 días ni se da vuelta. Puro: el «hoy» entra como dato.
 */
export const DIAS_MAXIMOS_DEL_PERIODO = 366;
export type PeriodoDeRetenciones = Readonly<{ desde: FechaCivil; hasta: FechaCivil }>;

export function periodoDeRetenciones(
  filtro: Readonly<{ desde?: string | undefined; hasta?: string | undefined }>,
  ahora: Date,
): Resultado<PeriodoDeRetenciones, "PERIODO_INVALIDO"> {
  const hoy = hoyEnArgentina(ahora);
  if (!hoy.ok) return err("PERIODO_INVALIDO");
  const desde = filtro.desde === undefined ? null : fechaCivilDesdeTexto(filtro.desde);
  const hasta = filtro.hasta === undefined ? null : fechaCivilDesdeTexto(filtro.hasta);
  if ((desde !== null && !desde.ok) || (hasta !== null && !hasta.ok))
    return err("PERIODO_INVALIDO");
  const mes = (f: FechaCivil) => mesCalendarioDesdeTexto(f.slice(0, 7));
  const mesDeHoy = mes(hoy.valor);
  if (!mesDeHoy.ok) return err("PERIODO_INVALIDO");
  let d: FechaCivil;
  let h: FechaCivil;
  if (desde === null && hasta === null) {
    d = primerDia(mesDeHoy.valor);
    h = ultimoDia(mesDeHoy.valor);
  } else {
    const dd = desde === null ? null : (desde as { valor: FechaCivil }).valor;
    const hh = hasta === null ? null : (hasta as { valor: FechaCivil }).valor;
    const mesD = mes((dd ?? hh) as FechaCivil);
    const mesH = mes((hh ?? dd) as FechaCivil);
    if (!mesD.ok || !mesH.ok) return err("PERIODO_INVALIDO");
    d = dd ?? primerDia(mesD.valor);
    h = hh ?? ultimoDia(mesH.valor);
  }
  if (d > h || diasEntre(d, h) + 1 > DIAS_MAXIMOS_DEL_PERIODO) return err("PERIODO_INVALIDO");
  return ok({ desde: d, hasta: h });
}
