import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { hoyEnArgentina } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";

/**
 * El «Período» de un comprobante de proveedor: el mes de IVA en el que se computa (primer día del mes, `AAAA-MM-01`). Una sola regla para el gasto y la mercadería (compra, factura, notas): quien no lo informa queda
 * en el mes de la fecha del comprobante. Puro: el «hoy» entra como dato (hora de Argentina, UTC-3), sin reloj ni azar. Decisión del dueño (04/12/2026): una factura que llega tarde entra en el mes en que se carga y no
 * modifica un mes ya presentado; la precarga es de la pantalla y el servidor solo valida la ventana.
 */
const FORMA_DEL_PERIODO = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** `AAAA-MM` (lo que dice un campo de mes) pasa al primer día de ese mes; ausente o vacío es `null`; otra cosa es inválida (`undefined`). */
export function leerPeriodo(valor: unknown): string | null | undefined {
  if (valor === undefined || valor === null || valor === "") return null;
  if (typeof valor !== "string") return undefined;
  return FORMA_DEL_PERIODO.test(valor) ? `${valor}-01` : undefined;
}

/** El primer día del mes de una fecha civil (`AAAA-MM-DD`): el período por defecto de un comprobante. */
export const periodoDeLaFecha = (fecha: string): string => `${fecha.slice(0, 7)}-01`;

/**
 * El período tiene que ser igual o posterior al mes de la fecha del comprobante (no se computa antes de que exista) y no posterior al mes actual de Argentina (no se adelanta un mes que no empezó). SUPUESTO (DEC-COM-056; a confirmar con el contador):
 * si fija otra ventana (ARCA deja computar el crédito en meses posteriores), se cambia acá y en ningún otro lugar. Los textos son `AAAA-MM-DD` de ancho fijo: el orden del texto es el del calendario.
 */
export function validarElPeriodoDelComprobante(
  periodo: string | undefined,
  fechaDelComprobante: string,
  ahora: Date,
): Resultado<null, "PERIODO_INVALIDO"> {
  if (periodo === undefined) return ok(null);
  const hoy = hoyEnArgentina(ahora);
  if (!hoy.ok) return err("PERIODO_INVALIDO");
  const dentro =
    periodo >= periodoDeLaFecha(fechaDelComprobante) && periodo <= periodoDeLaFecha(hoy.valor);
  return dentro ? ok(null) : err("PERIODO_INVALIDO");
}
