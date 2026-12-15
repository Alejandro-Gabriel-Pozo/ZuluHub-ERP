import type { Resultado } from "../resultado/resultado";
import { textoDeUnaLineaDesdeTexto, type MotivoDeTextoInvalido } from "./texto-de-una-linea";

/**
 * FICHA DEL DATO: MOTIVO DE UN BLOQUEO DE HABITACIÓN («Pintura», «Arreglo de la ducha»; Reservas). Obligatorio y de 1 a 200 caracteres, con al menos una letra. Se apoya en `texto-de-una-linea`
 * (lista de PERMITIDOS, la base): sin `¿ ? ! % $` (esos signos son solo de los datos del catálogo). El largo lo repite la base (`bloqueo_motivo_ck`, 0172) y lo compara
 * `reservas-bloqueos-migracion.test.ts`.
 * Previene: un bloqueo sin explicación (nadie sabe por qué la habitación está fuera de venta) y un texto que el listado o el PDF no pueden dibujar.
 */
export const LARGO_MAXIMO_DEL_MOTIVO_DE_BLOQUEO = 200;

export function motivoDeBloqueoDesdeTexto(texto: string): Resultado<string, MotivoDeTextoInvalido> {
  return textoDeUnaLineaDesdeTexto(texto, {
    maximo: LARGO_MAXIMO_DEL_MOTIVO_DE_BLOQUEO,
    exigirUnaLetra: true,
  });
}
