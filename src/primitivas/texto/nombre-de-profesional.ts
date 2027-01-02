import type { Resultado } from "../resultado/resultado";
import { textoDeUnaLineaDesdeTexto, type MotivoDeTextoInvalido } from "./texto-de-una-linea";

/**
 * FICHA DEL DATO: NOMBRE DE UN PROFESIONAL DE TURNOS («Sol», «Dr. Pérez»; 0425). Obligatorio, de 1 a 80 caracteres y con al menos una letra (lista de PERMITIDOS de `texto-de-una-linea`).
 * Único entre los recursos por franja de la sucursal sin distinguir mayúsculas (`recurso_nombre_uk`, 0420). El largo lo repite la base (`recurso_nombre_ck`).
 */
export const LARGO_MAXIMO_DEL_NOMBRE_DE_PROFESIONAL = 80;

export function nombreDeProfesionalDesdeTexto(
  texto: string,
): Resultado<string, MotivoDeTextoInvalido> {
  return textoDeUnaLineaDesdeTexto(texto, {
    maximo: LARGO_MAXIMO_DEL_NOMBRE_DE_PROFESIONAL,
    exigirUnaLetra: true,
  });
}
