import {
  diaCivilEnArgentina,
  instanteIsoEnArgentina,
} from "../../../primitivas/tiempo/instante-en-argentina";

/**
 * ENTRADA ANTICIPADA y SALIDA TARDE: la hora de la habitación contra la hora de Argentina de AHORA. Solo AVISA, nunca traba. Anticipada: una confirmada, el día de su entrada y antes de la hora.
 * Tarde: el huésped en la casa, pasada la hora de salida o ya otro día (`dia` lo dice, para que «a las 10:00» no se lea como hoy). Justo a la hora no se avisa.
 */
export type AvisoDeHorario = Readonly<{
  tipo: "ENTRADA_ANTICIPADA" | "SALIDA_TARDE";
  /** La hora de la habitación, `HH:MM`. */
  hora: string;
  /** La fecha de salida, solo si no es la de hoy; si no, `null`. */
  dia: string | null;
}>;

export type DatosDelHorario = Readonly<{
  estado: string;
  /** Fechas civiles `AAAA-MM-DD`. */
  entrada: string;
  salida: string;
  horaEntrada: string;
  horaSalida: string;
  ahora: Date;
}>;

const horaDePared = (instante: Date): string => instanteIsoEnArgentina(instante).slice(11, 16);

export function avisoDeHorario(d: DatosDelHorario): AvisoDeHorario | null {
  const hoy = diaCivilEnArgentina(d.ahora);
  const hora = horaDePared(d.ahora);
  if (d.estado === "CONFIRMADA") {
    return hoy === d.entrada && hora < d.horaEntrada
      ? { tipo: "ENTRADA_ANTICIPADA", hora: d.horaEntrada, dia: null }
      : null;
  }
  const pasada = hoy > d.salida || (hoy === d.salida && hora > d.horaSalida);
  return d.estado === "EN_CASA" && pasada
    ? { tipo: "SALIDA_TARDE", hora: d.horaSalida, dia: hoy === d.salida ? null : d.salida }
    : null;
}
