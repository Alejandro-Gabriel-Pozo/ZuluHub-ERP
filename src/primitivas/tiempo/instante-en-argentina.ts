/**
 * Un instante como texto ISO 8601 con su desfase de Argentina: `2026-11-25T21:14:05-03:00`. Argentina es UTC-3 todo el año (sin horario de verano, regla permanente del
 * proyecto, como `ZONA_DE_ARGENTINA`), así que alcanza con restar tres horas y rotular el desfase. Es para los archivos que salen del sistema (Excel), donde el instante
 * tiene que leerse igual en cualquier computadora. Sin reloj: el instante lo da quien llama. Un instante inválido lanza `RangeError` (lo hace `toISOString`).
 */
/** El desfase de Argentina respecto de UTC en milisegundos (UTC-3 todo el año). Una sola definición: nadie más escribe `3 * 60 * 60 * 1000`. */
export const DESFASE_DE_ARGENTINA_EN_MS = 3 * 60 * 60 * 1000;

export function instanteIsoEnArgentina(instante: Date): string {
  const t = instante.getTime();
  return `${new Date(t - DESFASE_DE_ARGENTINA_EN_MS).toISOString().slice(0, 19)}-03:00`;
}

/** El instante en que empieza el día civil `AAAA-MM-DD` en Argentina (las 00:00, que son las 03:00 UTC). Una fecha inválida da un `Date` inválido. */
export function inicioDelDiaEnArgentina(fecha: string): Date {
  return new Date(Date.parse(`${fecha}T00:00:00Z`) + DESFASE_DE_ARGENTINA_EN_MS);
}

/** El día civil de Argentina de un instante, `AAAA-MM-DD` (el de las 23:30 de Argentina es el suyo, no el siguiente en UTC). Un instante inválido lanza `RangeError`. */
export function diaCivilEnArgentina(instante: Date): string {
  return new Date(instante.getTime() - DESFASE_DE_ARGENTINA_EN_MS).toISOString().slice(0, 10);
}
