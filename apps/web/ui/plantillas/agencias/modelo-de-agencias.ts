import { porcentajeDesdeTexto } from "../../../../../src/primitivas/cantidad/porcentaje";
import { comisionesDe } from "../../../../../src/primitivas/dinero/comision";
import { importeATexto, importeDesdeTexto } from "../../../../../src/primitivas/dinero/importe";
import { importeGuardadoParaMostrar } from "../../../../../src/primitivas/dinero/importe-para-mostrar";
import { ARS } from "../../../../../src/primitivas/dinero/moneda";

/**
 * El modelo de vista de «Agencias y comisiones». Puro: sin React ni servidor. No decide permisos ni importes: la comisión se calcula con la MISMA función que usa el servidor (`primitivas/dinero/comision`),
 * así lo que suman las filas es el total que después se registra; si algo cambió en el medio, el servidor lo rechaza (`IMPORTE_CAMBIO`).
 */

export const MAXIMO_POR_LIQUIDACION = 200;

export type HabitacionPendiente = Readonly<{
  estadiaId: string;
  titular: string;
  entrada: string;
  salida: string;
  base: string;
  porcentaje: string;
  comision: string;
  /** `false`: sin precio cargado; se muestra y no se puede elegir. */
  conPrecio: boolean;
  /** Sin precio: si todavía se le puede cargar en la reserva. */
  sePuedeCargar: boolean;
}>;

/** `10.50` → `10,50 %`. */
export const porcentajeVisible = (porcentaje: string): string =>
  `${porcentaje.replace(".", ",")} %`;

/** El importe guardado como se lee (`$ 1.500,00`). */
export function pesos(texto: string): string {
  const visto = importeGuardadoParaMostrar(texto);
  return `$ ${visto.ok ? visto.valor : texto}`;
}

/** Las que salieron entre `desde` y `hasta` (vacío = sin ese límite), en el orden en que vienen. */
export function filtradasPorSalida(
  habitaciones: readonly HabitacionPendiente[],
  desde: string,
  hasta: string,
): readonly HabitacionPendiente[] {
  return habitaciones.filter(
    (h) => (desde === "" || h.salida >= desde) && (hasta === "" || h.salida <= hasta),
  );
}

export type Seleccion = Readonly<{
  /** El total de lo TILDADO (aunque el filtro no lo muestre). */
  total: string;
  /** La comisión de cada tildada; suman exactamente `total`. */
  porHabitacion: ReadonlyMap<string, string>;
  ids: readonly string[];
}>;

export function seleccionDe(
  habitaciones: readonly HabitacionPendiente[],
  tildadas: ReadonlySet<string>,
): Seleccion {
  const elegidas = habitaciones.filter((h) => tildadas.has(h.estadiaId));
  const { total, partes } = comisionesDe(
    elegidas.map((h) => ({
      base: importeDesdeTexto(ARS, h.base),
      porcentaje: porcentajeDesdeTexto(h.porcentaje),
    })),
  );
  return {
    total: importeATexto(total),
    porHabitacion: new Map(
      elegidas.map((h, i) => [h.estadiaId, importeATexto(partes[i] ?? total)]),
    ),
    ids: elegidas.map((h) => h.estadiaId),
  };
}
