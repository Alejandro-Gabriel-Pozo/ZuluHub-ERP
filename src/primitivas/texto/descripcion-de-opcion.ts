import type { Resultado } from "../resultado/resultado";
import { textoDeUnaLineaDesdeTexto, type MotivoDeTextoInvalido } from "./texto-de-una-linea";

/**
 * FICHA DEL DATO: DESCRIPCIÓN DE UNA OPCIÓN (decisión del dueño, 02/12/2026, «C»). La línea breve que dice qué lleva la opción («Rosa: tomate y crema») y que el cliente
 * lee en la tarjeta del plato. Es de la FICHA DE LA OPCIÓN (una por empresa), no de cada plato. Largo 1 a 120 (como el tope de Motor2, `OpcionDeGrupo.descripcionEnCarta`);
 * una línea, con la lista de permitidos de los textos de catálogo (los seis signos `¿ ¡ ? ! % $` valen acá, como en el nombre de la opción). Es un texto escrito a mano:
 * nunca se deriva de la receta ni de los insumos. El largo vive UNA vez, acá; la base lo copia en `ficha_de_opcion_descripcion_ck` y una prueba compara las dos.
 */
export const LARGO_MAXIMO_DE_LA_DESCRIPCION_DE_OPCION = 120;

export function descripcionDeOpcionDesdeTexto(
  texto: string,
): Resultado<string, MotivoDeTextoInvalido> {
  return textoDeUnaLineaDesdeTexto(texto, {
    maximo: LARGO_MAXIMO_DE_LA_DESCRIPCION_DE_OPCION,
    exigirUnaLetra: false,
    conSignosDeCatalogo: true,
  });
}
