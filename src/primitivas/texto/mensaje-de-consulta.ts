import type { Resultado } from "../resultado/resultado";
import { TOPE_DE_CARACTERES_DE_LA_NOTA_DE_ESTADIA } from "./nota-de-estadia";
import { textoDeUnaLineaDesdeTexto, type MotivoDeTextoInvalido } from "./texto-de-una-linea";

/**
 * FICHA DEL DATO: MENSAJE DE UNA CONSULTA de alojamiento (DEC-RES-229): lo que pregunta quien consulta («¿Aceptan
 * mascotas?»). Opcional. Se apoya en `texto-de-una-linea` (lista de PERMITIDOS) CON `¿ ¡ ? ! % $`, porque una consulta
 * es una pregunta: es el mismo conjunto que repite la base (`texto_de_catalogo_valido`, en `consulta_mensaje_ck`).
 * SUPUESTO (DEC-RES-229): esos signos en el mensaje, pendiente del dueño.
 * Pendiente para «Reservar»: la nota de la reserva NO los admite; no se recorta al copiar, se decide antes (Padre).
 */
export const TOPE_DE_CARACTERES_DEL_MENSAJE_DE_CONSULTA = TOPE_DE_CARACTERES_DE_LA_NOTA_DE_ESTADIA;

export function mensajeDeConsultaDesdeTexto(
  texto: string,
): Resultado<string, MotivoDeTextoInvalido> {
  return textoDeUnaLineaDesdeTexto(texto, {
    maximo: TOPE_DE_CARACTERES_DEL_MENSAJE_DE_CONSULTA,
    exigirUnaLetra: false,
    conSignosDeCatalogo: true,
  });
}
