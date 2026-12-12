import type { Resultado } from "../resultado/resultado";
import { textoDeUnaLineaDesdeTexto, type MotivoDeTextoInvalido } from "./texto-de-una-linea";

/**
 * FICHA DEL DATO: NOMBRE Y DESCRIPCIÓN DE UNA CAMA («Doble twin» y «2 camas individuales»; Reservas): la cama que se elige dentro de un armado. El nombre es obligatorio, de 1 a 60 caracteres, con al
 * menos una letra y único por empresa sin distinguir mayúsculas (`cama_nombre_uk`, 0175); la descripción es obligatoria, de 1 a 80 caracteres. Se apoyan en `texto-de-una-linea` (lista de
 * PERMITIDOS, la base). Los largos los repite la base (`cama_nombre_ck`, `cama_descripcion_ck`) y los compara `reservas-armados-migracion.test.ts`.
 * Previene: una cama «Twin» y otra «TWIN» en la misma empresa y un campo de pantalla con un tope distinto del que acepta el servidor.
 */
export const TOPE_DE_CARACTERES_DEL_NOMBRE_DE_CAMA = 60;
export const TOPE_DE_CARACTERES_DE_LA_DESCRIPCION_DE_CAMA = 80;

export function nombreDeCamaDesdeTexto(texto: string): Resultado<string, MotivoDeTextoInvalido> {
  return textoDeUnaLineaDesdeTexto(texto, {
    maximo: TOPE_DE_CARACTERES_DEL_NOMBRE_DE_CAMA,
    exigirUnaLetra: true,
  });
}

export function descripcionDeCamaDesdeTexto(
  texto: string,
): Resultado<string, MotivoDeTextoInvalido> {
  return textoDeUnaLineaDesdeTexto(texto, {
    maximo: TOPE_DE_CARACTERES_DE_LA_DESCRIPCION_DE_CAMA,
    exigirUnaLetra: true,
  });
}
