import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import type { TextosDeCargarALaHabitacion } from "./modelo-de-cargar-a-la-habitacion";

/** Los textos de «Cargar a la habitación» ya resueltos (los del dueño, en `textos-de-consumos.ts`). Acá no se arma ninguno nuevo. */
export function textosDeCargarALaHabitacion(): TextosDeCargarALaHabitacion {
  return {
    cargar: texto({}, "ventas.habitacion.cargar"),
    elegir: texto({}, "ventas.habitacion.elegir"),
    sinHuespedes: texto({}, "ventas.habitacion.sin_huespedes"),
    sinConsumos: texto({}, "ventas.habitacion.sin_consumos"),
  };
}

/** «Cargado a la habitación 12.» */
export const rotuloDeCargado = (habitacion: string): string =>
  texto({}, "ventas.habitacion.cargado", { habitacion });

/** «La habitación 12 ya registró la salida. Cobrá este consumo en el momento.» */
export const rotuloDeYaSalio = (numero: string): string =>
  texto({}, "ventas.habitacion.ya_salio", { numero });
