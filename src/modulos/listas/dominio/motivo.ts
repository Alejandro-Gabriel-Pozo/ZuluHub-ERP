import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { explicacionDesdeTexto } from "../../cierre/publico";

/**
 * FICHA DEL DATO: MOTIVO DE NEGOCIO DE UNA EMPRESA (dueño, 25/12/2026; migración 0290, `motivo` y `motivo_tipo`).
 *
 * - Qué es: una opción de una lista que cada empresa adapta (por qué se anula, por qué se cierra sin cobrar). El TEXTO es de la empresa;
 *   el TIPO es del sistema, manda lo que el motivo hace y no cambia nunca. Nada se borra: se desactiva y se reactiva.
 * - Cómo se escribe: los caracteres de la explicación del cierre (una regla, un lugar; la base la repite en `motivo_texto_ck`), de 1 a
 *   `LARGO_MAXIMO_DEL_TEXTO_DE_MOTIVO`. No hay dos ACTIVOS con el mismo texto en una lista (sin distinguir mayúsculas ni acentos; lo decide la base).
 * - «Otro» (`fijo`): uno por lista, sembrado, no se corrige ni se desactiva, y quien lo usa escribe el detalle.
 */
export const LARGO_MAXIMO_DEL_TEXTO_DE_MOTIVO = 60;

/** Las listas y sus tipos: la tabla global `motivo_tipo` las repite (una prueba las compara). */
export const TIPOS_DE_MOTIVO = {
  ANULAR_ENVIADO: ["CORRECCION_DE_CARGA", "NO_SE_PREPARO_O_VOLVIO", "SE_PERDIO_O_SE_CONSUMIO"],
  ANULAR_TICKET: ["CORRECCION_DE_CARGA", "VOLVIO", "SE_PERDIO"],
  CERRAR_SIN_COBRAR: ["PAGA_DESPUES", "SE_FUE_SIN_PAGAR"],
  DAR_POR_PERDIDA: ["PERDIDA"],
  CORTESIA: ["CORTESIA"],
} as const satisfies Record<string, readonly string[]>;

export type ListaDeMotivos = keyof typeof TIPOS_DE_MOTIVO;

export function listaDeMotivosDesdeTexto(
  texto: unknown,
): Resultado<ListaDeMotivos, "LISTA_INVALIDA"> {
  return typeof texto === "string" && Object.hasOwn(TIPOS_DE_MOTIVO, texto)
    ? ok(texto as ListaDeMotivos)
    : err("LISTA_INVALIDA");
}

export function tipoDeMotivoDesdeTexto(
  lista: ListaDeMotivos,
  texto: unknown,
): Resultado<string, "TIPO_INVALIDO"> {
  const tipo = TIPOS_DE_MOTIVO[lista].find((t) => t === texto);
  return tipo === undefined ? err("TIPO_INVALIDO") : ok(tipo);
}

export function textoDeMotivoDesdeTexto(
  texto: unknown,
): Resultado<string, "MOTIVO_TEXTO_INVALIDO"> {
  if (typeof texto !== "string") return err("MOTIVO_TEXTO_INVALIDO");
  const canonico = explicacionDesdeTexto(texto);
  if (!canonico.ok || canonico.valor === null) return err("MOTIVO_TEXTO_INVALIDO");
  return canonico.valor.length > LARGO_MAXIMO_DEL_TEXTO_DE_MOTIVO
    ? err("MOTIVO_TEXTO_INVALIDO")
    : ok(canonico.valor);
}
