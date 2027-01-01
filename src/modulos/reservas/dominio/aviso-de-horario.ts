import {
  diaCivilEnArgentina,
  instanteIsoEnArgentina,
} from "../../../primitivas/tiempo/instante-en-argentina";

/**
 * ENTRADA ANTICIPADA y SALIDA TARDE: la hora de la habitación contra la hora de Argentina de AHORA. Solo AVISA, nunca traba. Anticipada: una confirmada, el día de su entrada y antes de la hora.
 * «Entró antes»: en la casa, el día de su entrada y registrada antes de la hora (no dice nada: habilita cargar el recargo). Tarde: el huésped en la casa, pasada la hora de salida o ya otro día (`dia` lo dice, para que «a las 10:00» no se lea como hoy). Justo a la hora no se avisa.
 */
export type AvisoDeHorario = Readonly<{
  tipo: "ENTRADA_ANTICIPADA" | "ENTRO_ANTES" | "SALIDA_TARDE";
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
  /** Cuándo se registró la entrada; `null` si no entró. */
  entradaRegistradaEn: Date | null;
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
  if (d.estado !== "EN_CASA") return null;
  if (hoy > d.salida || (hoy === d.salida && hora > d.horaSalida)) {
    return { tipo: "SALIDA_TARDE", hora: d.horaSalida, dia: hoy === d.salida ? null : d.salida };
  }
  const entro = d.entradaRegistradaEn;
  return entro !== null &&
    hoy === d.entrada &&
    diaCivilEnArgentina(entro) === d.entrada &&
    horaDePared(entro) < d.horaEntrada
    ? { tipo: "ENTRO_ANTES", hora: d.horaEntrada, dia: null }
    : null;
}
