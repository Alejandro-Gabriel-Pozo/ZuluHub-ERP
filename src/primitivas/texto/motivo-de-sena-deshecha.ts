import type { Resultado } from "../resultado/resultado";
import { textoDeUnaLineaDesdeTexto, type MotivoDeTextoInvalido } from "./texto-de-una-linea";

/**
 * FICHA DEL DATO: POR QUÉ SE DESHACE UNA SEÑA APLICADA a una factura en cuenta corriente (queda en la auditoría). Texto de una línea de la lista de permitidos, largo 1 a 200 y con al menos una
 * letra (SUPUESTO, DEC-CCL-061: «.» o «123» no explican nada). La constante no se exporta: la regla de fuente única la confundiría con el 200 de otro motivo.
 */
const LARGO_MAXIMO = 200;

export function motivoDeSenaDeshechaDesdeTexto(
  texto: string,
): Resultado<string, MotivoDeTextoInvalido> {
  return textoDeUnaLineaDesdeTexto(texto, { maximo: LARGO_MAXIMO, exigirUnaLetra: true });
}
