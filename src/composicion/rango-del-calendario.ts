import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { diaDeLaSemana, sumarDias } from "../primitivas/tiempo/dias";
import { fechaCivilDesdeTexto, type FechaCivil } from "../primitivas/tiempo/fecha-civil";
import {
  diasDelMes,
  mesAnterior,
  mesCalendarioDesdeTexto,
  mesSiguiente,
  primerDia,
} from "../primitivas/tiempo/mes-calendario";

/**
 * El rango visible del «Calendario» de Reservas (maqueta v8 del dueño; DEC-RES-041). La lectura es A DEMANDA y siempre con rango: la semana (lunes a domingo, 7 noches) o el mes (de 28 a 31
 * noches) que contiene el día pedido o, sin pedido, el que contiene hoy. Una vista que no sea «semana» o «mes», o un día que no sea una fecha civil dentro de lo que la disponibilidad admite
 * (años 2001 a 2199), se toma como «sin pedido»: cierra al valor por defecto, nunca a un rango abierto. Las noches son `[desde, hasta)`. Puro: sin reloj (el «hoy» entra como dato), sin I/O.
 * Previene: un pedido sin tope (el rango lo fija el servidor, no la dirección) y una pantalla que muestra otro rango que el que se pidió. Chequeo: `rango-del-calendario.test.ts`.
 */

export const VISTAS_DEL_CALENDARIO = ["semana", "mes"] as const;
export type VistaDelCalendario = (typeof VISTAS_DEL_CALENDARIO)[number];

/** Las noches que cubre la semana. */
export const NOCHES_DE_LA_SEMANA = 7;
/** El tope de noches de la vista de mes. */
export const MAXIMO_DE_NOCHES_DEL_MES = 31;

const PRIMER_DIA_ADMITIDO = "2001-01-01";
const ULTIMO_DIA_ADMITIDO = "2199-12-31";

export type RangoDelCalendario = Readonly<{
  vista: VistaDelCalendario;
  /** La primera noche visible. */
  desde: FechaCivil;
  /** El primer día que ya no se ve. */
  hasta: FechaCivil;
  /** El `desde` de la vista anterior. */
  anterior: FechaCivil;
  /** El `desde` de la vista siguiente. */
  siguiente: FechaCivil;
  /** Cada noche visible, en orden. */
  noches: readonly FechaCivil[];
}>;

export type PedidoDelCalendario = Readonly<{ vista?: unknown; desde?: unknown }>;

const sumar = (fecha: FechaCivil, dias: number): Resultado<FechaCivil, "FECHA_INVALIDA"> => {
  const suma = sumarDias(fecha, dias);
  return suma.ok ? ok(suma.valor) : err("FECHA_INVALIDA");
};

/** El día pedido si es una fecha civil que la disponibilidad admite; si no, `hoy`. */
function anclaDelPedido(hoy: FechaCivil, pedido: unknown): FechaCivil {
  if (typeof pedido !== "string") return hoy;
  const fecha = fechaCivilDesdeTexto(pedido);
  return fecha.ok && fecha.valor >= PRIMER_DIA_ADMITIDO && fecha.valor <= ULTIMO_DIA_ADMITIDO
    ? fecha.valor
    : hoy;
}

function rangoDeLaSemana(ancla: FechaCivil): Resultado<RangoDelCalendario, "FECHA_INVALIDA"> {
  const lunes = sumar(ancla, 1 - diaDeLaSemana(ancla));
  if (!lunes.ok) return lunes;
  const [hasta, anterior] = [sumar(lunes.valor, NOCHES_DE_LA_SEMANA), sumar(lunes.valor, -7)];
  if (!hasta.ok) return hasta;
  if (!anterior.ok) return anterior;
  return ok({
    vista: "semana",
    desde: lunes.valor,
    hasta: hasta.valor,
    anterior: anterior.valor,
    siguiente: hasta.valor,
    noches: [],
  });
}

function rangoDelMes(ancla: FechaCivil): Resultado<RangoDelCalendario, "FECHA_INVALIDA"> {
  const mes = mesCalendarioDesdeTexto(ancla.slice(0, 7));
  if (!mes.ok) return err("FECHA_INVALIDA");
  const [anterior, siguiente] = [mesAnterior(mes.valor), mesSiguiente(mes.valor)];
  if (!anterior.ok || !siguiente.ok) return err("FECHA_INVALIDA");
  const desde = primerDia(mes.valor);
  const hasta = sumar(desde, diasDelMes(mes.valor));
  if (!hasta.ok) return hasta;
  return ok({
    vista: "mes",
    desde,
    hasta: hasta.valor,
    anterior: primerDia(anterior.valor),
    siguiente: primerDia(siguiente.valor),
    noches: [],
  });
}

/** El rango del pedido (o el de hoy) con cada noche. */
export function rangoDelCalendario(
  hoy: FechaCivil,
  pedido: PedidoDelCalendario,
): Resultado<RangoDelCalendario, "FECHA_INVALIDA"> {
  const ancla = anclaDelPedido(hoy, pedido.desde);
  const base = pedido.vista === "mes" ? rangoDelMes(ancla) : rangoDeLaSemana(ancla);
  if (!base.ok) return base;
  const noches: FechaCivil[] = [];
  for (let i = 0; ; i += 1) {
    const noche = sumar(base.valor.desde, i);
    if (!noche.ok) return noche;
    if (noche.valor >= base.valor.hasta) break;
    noches.push(noche.valor);
  }
  return ok({ ...base.valor, noches });
}
