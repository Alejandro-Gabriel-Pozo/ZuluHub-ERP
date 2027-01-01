import {
  diaCivilEnArgentina,
  instanteIsoEnArgentina,
} from "../../../primitivas/tiempo/instante-en-argentina";

/**
 * ENTRADA ANTICIPADA y SALIDA TARDE: la hora de entrada o de salida de la habitación contra la hora de Argentina. Solo AVISA, nunca traba. Confirmada: mira la hora de AHORA (todavía no entró); en la
 * casa: si pasó la hora de salida el día de la salida y, si no, la hora en que se REGISTRÓ la entrada. Después de la fecha de salida no es «tarde»: es reprogramar. Justo a la hora no se avisa.
 */
export type AvisoDeHorario = Readonly<{
  tipo: "ENTRADA_ANTICIPADA" | "SALIDA_TARDE";
  /** La hora de la habitación, `HH:MM`. */
  hora: string;
}>;

export type DatosDelHorario = Readonly<{
  estado: string;
  /** Fechas civiles `AAAA-MM-DD`. */
  entrada: string;
  salida: string;
  horaEntrada: string;
  horaSalida: string;
  /** Cuándo se registró la entrada; `null` si no entró. */
  entradaRegistradaEn: Date | null;
  ahora: Date;
}>;

const horaDePared = (instante: Date): string => instanteIsoEnArgentina(instante).slice(11, 16);

const antesDeHora = (instante: Date, dia: string, hora: string): boolean =>
  diaCivilEnArgentina(instante) === dia && horaDePared(instante) < hora;

export function avisoDeHorario(d: DatosDelHorario): AvisoDeHorario | null {
  const anticipada = { tipo: "ENTRADA_ANTICIPADA", hora: d.horaEntrada } as const;
  if (d.estado === "CONFIRMADA") {
    return antesDeHora(d.ahora, d.entrada, d.horaEntrada) ? anticipada : null;
  }
  if (d.estado !== "EN_CASA") return null;
  if (diaCivilEnArgentina(d.ahora) === d.salida && horaDePared(d.ahora) > d.horaSalida) {
    return { tipo: "SALIDA_TARDE", hora: d.horaSalida };
  }
  const entro = d.entradaRegistradaEn;
  return entro !== null && antesDeHora(entro, d.entrada, d.horaEntrada) ? anticipada : null;
}
