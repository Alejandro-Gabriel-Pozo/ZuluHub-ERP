import type { Resultado } from "../resultado/resultado";
import { textoDeUnaLineaDesdeTexto, type MotivoDeTextoInvalido } from "./texto-de-una-linea";

/**
 * FICHA DEL DATO: NOMBRE DE UN ARMADO («Single», «Doble»; Reservas): cómo se vende una habitación según sus plazas. Obligatorio, de 1 a 60 caracteres, con al menos una letra. Único por empresa
 * sin distinguir mayúsculas (`armado_nombre_uk`, 0175). Se apoya en `texto-de-una-linea` (lista de PERMITIDOS, la base). El largo lo repite la base (`armado_nombre_ck`) y lo compara
 * `reservas-armados-migracion.test.ts`. Previene: un «Doble» y un «DOBLE» en la misma empresa y un campo de pantalla con un tope distinto del que acepta el servidor.
 */
export const TOPE_DE_CARACTERES_DEL_NOMBRE_DE_ARMADO = 60;

export function nombreDeArmadoDesdeTexto(texto: string): Resultado<string, MotivoDeTextoInvalido> {
  return textoDeUnaLineaDesdeTexto(texto, {
    maximo: TOPE_DE_CARACTERES_DEL_NOMBRE_DE_ARMADO,
    exigirUnaLetra: true,
  });
}
