import type { Resultado } from "../resultado/resultado";
import { textoDeUnaLineaDesdeTexto, type MotivoDeTextoInvalido } from "./texto-de-una-linea";

/**
 * FICHA DEL DATO: NOMBRE DE UNA HABITACIÓN («101», «Cabaña del lago», «PB 3»; Reservas, PR-1). Obligatorio y de 1 a 80 caracteres; NO exige una letra, porque la mayoría de los hoteles
 * numera sus habitaciones. Se apoya en `texto-de-una-linea` (lista de PERMITIDOS, la base). Único entre las habitaciones de la sucursal sin distinguir mayúsculas (`recurso_nombre_uk`, 0168; por modelo desde 0420). El largo lo repite la base
 * (`recurso_nombre_ck`) y lo compara `reservas-habitaciones-migracion.test.ts`.
 * Previene: dos habitaciones «101» en la misma sucursal y un nombre que el PDF de la reserva no puede dibujar.
 */
export const LARGO_MAXIMO_DEL_NOMBRE_DE_HABITACION = 80;

export function nombreDeHabitacionDesdeTexto(
  texto: string,
): Resultado<string, MotivoDeTextoInvalido> {
  return textoDeUnaLineaDesdeTexto(texto, {
    maximo: LARGO_MAXIMO_DEL_NOMBRE_DE_HABITACION,
    exigirUnaLetra: false,
  });
}
