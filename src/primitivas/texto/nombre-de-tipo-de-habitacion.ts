import type { Resultado } from "../resultado/resultado";
import { textoDeUnaLineaDesdeTexto, type MotivoDeTextoInvalido } from "./texto-de-una-linea";

/**
 * FICHA DEL DATO: NOMBRE DE UN TIPO DE HABITACIÓN («Doble», «Suite con vista», «Cabaña 4 personas»; Reservas, PR-1). Obligatorio, de 1 a 80 caracteres y con al menos una letra; se apoya en
 * `texto-de-una-linea` (lista de PERMITIDOS, la base, sin los signos del catálogo). Único por sucursal sin distinguir mayúsculas (`categoria_nombre_uk`, 0168). El largo lo repite la base
 * (`categoria_nombre_ck`, con `texto_de_catalogo_valido`) y lo compara `reservas-habitaciones-migracion.test.ts`. Vive acá, una sola vez, para que el dominio, el formulario y la prueba de la base lo importen.
 * Previene: un tipo «Doble» y otro «DOBLE» en la misma sucursal, y un campo de la pantalla con un tope distinto del que acepta el servidor.
 */
export const LARGO_MAXIMO_DEL_NOMBRE_DE_TIPO_DE_HABITACION = 80;

export function nombreDeTipoDeHabitacionDesdeTexto(
  texto: string,
): Resultado<string, MotivoDeTextoInvalido> {
  return textoDeUnaLineaDesdeTexto(texto, {
    maximo: LARGO_MAXIMO_DEL_NOMBRE_DE_TIPO_DE_HABITACION,
    exigirUnaLetra: true,
  });
}
