import type { Resultado } from "../resultado/resultado";
import { textoDeUnaLineaDesdeTexto, type MotivoDeTextoInvalido } from "./texto-de-una-linea";

/**
 * FICHA DEL DATO: MOTIVO DE CANCELACIÓN DE UNA ESTADÍA (Reservas): por qué se cancela una estadía. Obligatorio, de 1 a 200 caracteres, con al menos una letra. Se apoya en `texto-de-una-linea` (lista de PERMITIDOS, la base): sin `¿ ? ! % $` (esos signos son solo de los datos del catálogo).
 * El largo lo repite la base (`estadia_motivo_ck`, 0173) y lo compara `reservas-estadias-migracion.test.ts`.
 * Previene: un dato que se acepta al cargarlo y después no se puede imprimir o rompe un listado, y que cada pantalla fije su propio largo.
 */
export const TOPE_DE_CARACTERES_DEL_MOTIVO_DE_CANCELACION = 200;

export function motivoDeCancelacionDesdeTexto(
  texto: string,
): Resultado<string, MotivoDeTextoInvalido> {
  return textoDeUnaLineaDesdeTexto(texto, {
    maximo: TOPE_DE_CARACTERES_DEL_MOTIVO_DE_CANCELACION,
    exigirUnaLetra: true,
  });
}
