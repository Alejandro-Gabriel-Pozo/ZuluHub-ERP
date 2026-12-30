import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { textoDeUnaLineaDesdeTexto } from "../../../primitivas/texto/texto-de-una-linea";

/**
 * El motivo de una anulación (obligatorio, queda en el registro): una línea de texto de hasta 500 caracteres, con la lista de permitidos de siempre. El
 * mismo límite lo repite la base (`recepcion_motivo_ck` y sus hermanas) y lo compara una prueba de integración.
 */
export const MAXIMO_DEL_MOTIVO_DE_ANULACION = 500;
export function motivoDeAnulacionDesdeTexto(texto: unknown): Resultado<string, "MOTIVO_REQUERIDO"> {
  if (typeof texto !== "string") return err("MOTIVO_REQUERIDO");
  const motivo = textoDeUnaLineaDesdeTexto(texto, {
    maximo: MAXIMO_DEL_MOTIVO_DE_ANULACION,
    exigirUnaLetra: true,
  });
  return motivo.ok ? ok(motivo.valor) : err("MOTIVO_REQUERIDO");
}
