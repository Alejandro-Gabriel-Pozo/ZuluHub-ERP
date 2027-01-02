import { minutosDelDia } from "../../../primitivas/tiempo/hora-del-dia";
import { inicioDelDiaEnArgentina } from "../../../primitivas/tiempo/instante-en-argentina";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fechaDelModulo, horaDelModulo } from "./habitaciones";

/** Las reglas puras de un turno. Sin reloj, sin azar y sin I/O: el «ahora» entra como dato. */

export type TramoDelTurno = Readonly<{ inicio: Date; fin: Date }>;

export type PedidoDeTramo = Readonly<{
  /** `AAAA-MM-DD` del inicio, en Argentina. */
  fecha: unknown;
  /** `HH:MM`. */
  horaDesde: unknown;
}>;

/** El tramo `[inicio, fin)` en instantes: el fin es el inicio más la duración del servicio (DEC-RES-216). No se carga uno que ya terminó. */
export function tramoDelTurno(
  pedido: PedidoDeTramo,
  duracionMinutos: number,
  ahora: Date,
): Resultado<TramoDelTurno, "FECHA_INVALIDA" | "HORA_INVALIDA" | "FECHA_EN_EL_PASADO"> {
  const dia = fechaDelModulo(pedido.fecha);
  if (!dia.ok) return dia;
  const hora = horaDelModulo(pedido.horaDesde);
  if (!hora.ok) return hora;
  const inicio = new Date(
    inicioDelDiaEnArgentina(dia.valor).getTime() + minutosDelDia(hora.valor) * 60_000,
  );
  const fin = new Date(inicio.getTime() + duracionMinutos * 60_000);
  if (fin.getTime() <= ahora.getTime()) return err("FECHA_EN_EL_PASADO");
  return ok({ inicio, fin });
}
