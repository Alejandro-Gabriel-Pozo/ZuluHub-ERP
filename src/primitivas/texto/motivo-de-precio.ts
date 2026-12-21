import type { Resultado } from "../resultado/resultado";
import { textoDeUnaLineaDesdeTexto, type MotivoDeTextoInvalido } from "./texto-de-una-linea";

/**
 * FICHA DEL DATO: MOTIVO DE PRECIO (Reservas): por qué se ajusta o se quita un precio pactado, o por qué una noche va sin cargo (cortesía). De 1 a 200 caracteres, con al menos una letra
 * (la base de `texto-de-una-linea`: lista de PERMITIDOS). El largo lo repite la base (`pacto_motivo_ck` y `renglon_cortesia_ck`) y lo compara `reservas-renglones-migracion.test.ts`.
 * Previene: una noche gratis o un precio cambiado sin explicación, y que cada pantalla fije su propio largo.
 */
export const TOPE_DE_CARACTERES_DEL_MOTIVO_DE_PRECIO = 200;

export function motivoDePrecioDesdeTexto(texto: string): Resultado<string, MotivoDeTextoInvalido> {
  return textoDeUnaLineaDesdeTexto(texto, {
    maximo: TOPE_DE_CARACTERES_DEL_MOTIVO_DE_PRECIO,
    exigirUnaLetra: true,
  });
}
