import type { Resultado } from "../resultado/resultado";
import { textoDeUnaLineaDesdeTexto, type MotivoDeTextoInvalido } from "./texto-de-una-linea";

/**
 * FICHA DEL DATO: NOTA DE UNA ESTADÍA (Reservas): lo que el hotel anota de la estadía («Llega tarde», «Cama extra»). Opcional, de 1 a 500 caracteres. Se apoya en `texto-de-una-linea` (lista de PERMITIDOS, la base): sin `¿ ? ! % $` (esos signos son solo de los datos del catálogo).
 * El largo lo repite la base (`estadia_nota_ck`, 0173) y lo compara `reservas-estadias-migracion.test.ts`.
 * Previene: un dato que se acepta al cargarlo y después no se puede imprimir o rompe un listado, y que cada pantalla fije su propio largo.
 */
export const TOPE_DE_CARACTERES_DE_LA_NOTA_DE_ESTADIA = 500;

export function notaDeEstadiaDesdeTexto(texto: string): Resultado<string, MotivoDeTextoInvalido> {
  return textoDeUnaLineaDesdeTexto(texto, {
    maximo: TOPE_DE_CARACTERES_DE_LA_NOTA_DE_ESTADIA,
    exigirUnaLetra: false,
  });
}
