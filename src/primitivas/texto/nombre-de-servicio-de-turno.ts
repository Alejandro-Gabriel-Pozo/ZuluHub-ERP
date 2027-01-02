import type { Resultado } from "../resultado/resultado";
import { textoDeUnaLineaDesdeTexto, type MotivoDeTextoInvalido } from "./texto-de-una-linea";

/**
 * FICHA DEL DATO: NOMBRE DE UN SERVICIO DE TURNO («Corte», «Corte y barba»; 0422). Obligatorio, de 1 a 80 caracteres y con al menos una letra (lista de PERMITIDOS de `texto-de-una-linea`).
 * Único por sucursal sin distinguir mayúsculas (`servicio_de_turno_nombre_uk`). El largo lo repite la base (`servicio_de_turno_nombre_ck`).
 */
export const LARGO_MAXIMO_DEL_NOMBRE_DE_SERVICIO = 80;

export function nombreDeServicioDeTurnoDesdeTexto(
  texto: string,
): Resultado<string, MotivoDeTextoInvalido> {
  return textoDeUnaLineaDesdeTexto(texto, {
    maximo: LARGO_MAXIMO_DEL_NOMBRE_DE_SERVICIO,
    exigirUnaLetra: true,
  });
}
