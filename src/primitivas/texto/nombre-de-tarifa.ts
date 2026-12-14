import type { Resultado } from "../resultado/resultado";
import { textoDeUnaLineaDesdeTexto, type MotivoDeTextoInvalido } from "./texto-de-una-linea";

/**
 * FICHA DEL DATO: NOMBRE DE UNA TARIFA («Rack doble», «Temporada alta», «Doble descuento»; Reservas, T2) y NOMBRE DE UN FERIADO («Año nuevo», «Revolución de Mayo»). Obligatorios, de 1 a
 * 80 caracteres y con al menos una letra; se apoyan en `texto-de-una-linea` (lista de PERMITIDOS, la base). El nombre de la tarifa es único por sucursal sin distinguir mayúsculas
 * (`tarifa_nombre_uk`, 0183); se dice «tarifa» o «plan de tarifa», nunca «plan» a secas (D-53). El largo lo repite la base (`tarifa_nombre_ck` y `feriado_nombre_ck`, con
 * `texto_de_catalogo_valido`) y lo compara `tarifas-migracion.test.ts`.
 * Previene: dos tarifas «Rack» y «RACK» en la misma sucursal y un campo de la pantalla con un tope distinto del que acepta el servidor.
 */
export const LARGO_MAXIMO_DEL_NOMBRE_DE_TARIFA = 80;
export const LARGO_MAXIMO_DEL_NOMBRE_DE_FERIADO = 80;

export function nombreDeTarifaDesdeTexto(texto: string): Resultado<string, MotivoDeTextoInvalido> {
  return textoDeUnaLineaDesdeTexto(texto, {
    maximo: LARGO_MAXIMO_DEL_NOMBRE_DE_TARIFA,
    exigirUnaLetra: true,
  });
}

export function nombreDeFeriadoDesdeTexto(texto: string): Resultado<string, MotivoDeTextoInvalido> {
  return textoDeUnaLineaDesdeTexto(texto, {
    maximo: LARGO_MAXIMO_DEL_NOMBRE_DE_FERIADO,
    exigirUnaLetra: true,
  });
}
