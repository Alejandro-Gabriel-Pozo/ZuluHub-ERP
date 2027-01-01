import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { minutosDelDia } from "../../../primitivas/tiempo/hora-del-dia";
import { inicioDelDiaEnArgentina } from "../../../primitivas/tiempo/instante-en-argentina";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fechaDelModulo, horaDelModulo } from "./habitaciones";

/** Las reglas puras de un turno. Sin reloj, sin azar y sin I/O: el «ahora» entra como dato. La base repite la duración máxima y los minutos enteros (`turno_tramo_ck`, 0421). */

/** SUPUESTO (DEC-RES-211): un turno no dura más de un día. */
export const MAXIMO_DE_HORAS_DE_UN_TURNO = 24;

export type TramoDelTurno = Readonly<{ inicio: Date; fin: Date }>;

export type PedidoDeTramo = Readonly<{
  /** `AAAA-MM-DD` del inicio, en Argentina. */
  fecha: unknown;
  /** `HH:MM`. */
  horaDesde: unknown;
  /** `AAAA-MM-DD` del final; sin dato, el mismo día. */
  fechaFin?: unknown;
  horaHasta: unknown;
}>;

const instante = (fecha: FechaCivil, minutos: number): Date =>
  new Date(inicioDelDiaEnArgentina(fecha).getTime() + minutos * 60_000);

/** El tramo `[inicio, fin)` en instantes. No se carga uno que ya terminó. */
export function tramoDelTurno(
  pedido: PedidoDeTramo,
  ahora: Date,
): Resultado<
  TramoDelTurno,
  "FECHA_INVALIDA" | "HORA_INVALIDA" | "RANGO_DE_NOCHES_INVALIDO" | "FECHA_EN_EL_PASADO"
> {
  const desde = fechaDelModulo(pedido.fecha);
  if (!desde.ok) return desde;
  const hasta =
    pedido.fechaFin === undefined || pedido.fechaFin === ""
      ? desde
      : fechaDelModulo(pedido.fechaFin);
  if (!hasta.ok) return hasta;
  const horaDesde = horaDelModulo(pedido.horaDesde);
  if (!horaDesde.ok) return horaDesde;
  const horaHasta = horaDelModulo(pedido.horaHasta);
  if (!horaHasta.ok) return horaHasta;
  const inicio = instante(desde.valor, minutosDelDia(horaDesde.valor));
  const fin = instante(hasta.valor, minutosDelDia(horaHasta.valor));
  const duracion = fin.getTime() - inicio.getTime();
  if (duracion <= 0 || duracion > MAXIMO_DE_HORAS_DE_UN_TURNO * 3_600_000) {
    return err("RANGO_DE_NOCHES_INVALIDO");
  }
  if (fin.getTime() <= ahora.getTime()) return err("FECHA_EN_EL_PASADO");
  return ok({ inicio, fin });
}
