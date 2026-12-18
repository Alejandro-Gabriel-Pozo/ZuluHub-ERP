/**
 * Un instante como texto ISO 8601 con su desfase de Argentina: `2026-11-25T21:14:05-03:00`. Argentina es UTC-3 todo el año (sin horario de verano, regla permanente del
 * proyecto, como `ZONA_DE_ARGENTINA`), así que alcanza con restar tres horas y rotular el desfase. Es para los archivos que salen del sistema (Excel), donde el instante
 * tiene que leerse igual en cualquier computadora. Sin reloj: el instante lo da quien llama. Un instante inválido lanza `RangeError` (lo hace `toISOString`).
 */
const TRES_HORAS_EN_MS = 3 * 60 * 60 * 1000;

export function instanteIsoEnArgentina(instante: Date): string {
  const t = instante.getTime();
  return `${new Date(t - TRES_HORAS_EN_MS).toISOString().slice(0, 19)}-03:00`;
}

const UN_DIA_EN_MS = 24 * 60 * 60 * 1000;

/** El día civil de Argentina (UTC-3, sin horario de verano, corte 00:00) de un instante, `AAAA-MM-DD`. Un instante inválido lanza `RangeError`. */
export function diaEnArgentina(instante: Date): string {
  return new Date(instante.getTime() - TRES_HORAS_EN_MS).toISOString().slice(0, 10);
}

/** El comienzo (00:00 de Argentina) de una fecha civil `AAAA-MM-DD` ya validada por quien llama. Una fecha que no es un día real da `Invalid Date`. */
export function inicioDelDiaEnArgentina(fecha: string): Date {
  return new Date(`${fecha}T00:00:00-03:00`);
}

/** El fin (las 24:00, el comienzo del día siguiente) de una fecha civil `AAAA-MM-DD` de Argentina: corte de CALENDARIO, no la hora de corte de una sucursal. */
export function finDelDiaEnArgentina(fecha: string): Date {
  return new Date(inicioDelDiaEnArgentina(fecha).getTime() + UN_DIA_EN_MS);
}
