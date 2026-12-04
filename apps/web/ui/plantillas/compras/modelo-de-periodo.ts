/**
 * El «Período» (mes de IVA) que se carga con la factura de mercadería, las notas y «Nuevo gasto» (PERIODO-1; DEC-COM-055). Puro: sin React, sin servidor y SIN leer el reloj: el «hoy» de Argentina (`AAAA-MM-DD`) entra como dato.
 * Una factura que llega tarde entra en el mes en que se carga y no modifica un mes ya presentado: si la fecha del comprobante es de un mes anterior al actual, el período viene precargado con el mes actual; si es del mes
 * actual (o posterior), queda vacío (= el mes de la fecha). La pantalla solo sugiere: que el período sea válido lo decide el servidor (`validarElPeriodoDelComprobante`).
 */

const FORMA_DE_UNA_FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Lo que la pantalla tiene del período: el valor del campo (una fecha `AAAA-MM-01`, o vacío) y si la persona lo tocó a mano. */
export type PeriodoEscrito = Readonly<{ periodo: string; periodoTocado: boolean }>;

/** El período que se sugiere: `AAAA-MM-01` del mes actual si la fecha es de un mes anterior; vacío si no hay fecha completa o es del mes actual o posterior. */
export function periodoSugeridoDeLaCompra(fechaDelComprobante: string, hoy: string): string {
  if (!FORMA_DE_UNA_FECHA.test(fechaDelComprobante) || !FORMA_DE_UNA_FECHA.test(hoy)) return "";
  // Las fechas son `AAAA-MM-DD` de ancho fijo: el orden del texto es el del calendario.
  return fechaDelComprobante.slice(0, 7) < hoy.slice(0, 7) ? `${hoy.slice(0, 7)}-01` : "";
}

/** Se muestra el aviso cuando la fecha es de un mes anterior al actual (con o sin período tocado a mano: el aviso explica la fecha). */
export const hayAvisoDePeriodoTardio = (fechaDelComprobante: string, hoy: string): boolean =>
  periodoSugeridoDeLaCompra(fechaDelComprobante, hoy) !== "";

/** Cambia la fecha: si la persona no tocó el período, la precarga acompaña a la fecha; si lo tocó, no se lo pisa. */
export function conLaFechaDelComprobante<T extends PeriodoEscrito & Readonly<{ fecha: string }>>(
  escrito: T,
  fecha: string,
  hoy: string,
): T {
  return {
    ...escrito,
    fecha,
    ...(escrito.periodoTocado ? {} : { periodo: periodoSugeridoDeLaCompra(fecha, hoy) }),
  };
}

/** La persona cambió el período a mano (aunque lo haya dejado vacío): desde ahora un cambio de fecha no lo pisa. */
export const conElPeriodoElegido = <T extends PeriodoEscrito>(escrito: T, periodo: string): T => ({
  ...escrito,
  periodo,
  periodoTocado: true,
});

/** El mes que se manda al servidor: el campo es una fecha y el servidor toma solo el mes (`AAAA-MM`); vacío, nada (el mes de la fecha). */
export const periodoParaElServidor = (periodo: string): string | null =>
  periodo === "" ? null : periodo.slice(0, 7);
