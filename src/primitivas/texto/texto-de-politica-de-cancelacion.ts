import { largoEnCaracteres } from "../contacto/una-linea";
import { err, ok, type Resultado } from "../resultado/resultado";
import {
  soloCaracteresPermitidosDeCatalogo,
  type MotivoDeTextoInvalido,
} from "./texto-de-una-linea";

/**
 * FICHA DEL DATO: TEXTO DE LA POLÍTICA DE CANCELACIÓN (Reservas, 0313): lo que escribe el hotel para mostrarle al huésped. Opcional, de varias líneas, hasta 2000 caracteres. LISTA DE PERMITIDOS:
 * lo mismo que un texto del catálogo (lleva «%» y «$»), más el salto de línea y la viñeta «•» con la que se arma una lista (dueño, 29/12/2026, acta A-104 punto 2). El tope lo pone quien llama (vive en el dominio de Reservas) y lo repite la base
 * (`politica_de_cancelacion_texto_ck`). Previene: invisibles, bidi, `<` y `>` en un texto que después se muestra o se imprime.
 */
/** Lo que se agrega a la lista de una línea: se saca antes de preguntar por el resto. */
const EXTRAS_PERMITIDOS = /[\n•]/g;

/** Deja el texto en su forma canónica (`""` si no hay nada) o dice por qué no sirve. */
export function textoDePoliticaDeCancelacionDesdeTexto(
  texto: string,
  maximo: number,
): Resultado<string, Exclude<MotivoDeTextoInvalido, "VACIO" | "SIN_LETRAS">> {
  const canonico = texto.replace(/\r\n?/g, "\n").replaceAll("\t", " ").normalize("NFC").trim();
  if (canonico === "") return ok("");
  const resto = canonico.replace(EXTRAS_PERMITIDOS, " ");
  if (!soloCaracteresPermitidosDeCatalogo(resto)) return err("CARACTER_PROHIBIDO");
  return largoEnCaracteres(canonico) > maximo ? err("DEMASIADO_LARGO") : ok(canonico);
}
