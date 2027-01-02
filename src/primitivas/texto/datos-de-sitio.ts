import { largoEnCaracteres } from "../contacto/una-linea";
import { err, ok, type Resultado } from "../resultado/resultado";
import {
  soloCaracteresPermitidosDeCatalogo,
  textoDeUnaLineaDesdeTexto,
  type MotivoDeTextoInvalido,
} from "./texto-de-una-linea";

/**
 * FICHAS DEL DATO: LOS TEXTOS DEL SITIO DE LA EMPRESA (migración 0481; SUPUESTO, DEC-DOM-003). El encabezado y el título de las sucursales van de 1 a 60; el texto, hasta 1500
 * contando los saltos de línea. La base los copia en los CHECK de `sitio_de_empresa` y una prueba falla si difieren. Costo de revertir: cambiar el número y el CHECK.
 */
export const LARGO_MAXIMO_EN_EL_SITIO = { titulo: 60, texto: 1500 } as const;

const linea = (texto: string, maximo: number) =>
  textoDeUnaLineaDesdeTexto(texto, { maximo, exigirUnaLetra: false, conSignosDeCatalogo: true });

export function encabezadoDelSitioDesdeTexto(
  texto: string,
): Resultado<string, MotivoDeTextoInvalido> {
  return linea(texto, LARGO_MAXIMO_EN_EL_SITIO.titulo);
}

export function tituloDeLasSucursalesDesdeTexto(
  texto: string,
): Resultado<string, MotivoDeTextoInvalido> {
  return linea(texto, LARGO_MAXIMO_EN_EL_SITIO.titulo);
}

/**
 * Lo que el TEXTO del sitio (solo él: los títulos no) suma a la lista del catálogo (SUPUESTO, DEC-DOM-004): el mail, la comilla que ponen solos los teléfonos, las
 * viñetas, los puntos suspensivos de una tecla y los emojis. Comillas rectas, `’ “ ”` y las rayas `- – —` ya están en la del catálogo. Sigue siendo lista de permitidos: `<`, `>`, los de control y los
 * invisibles no entran; la tabulación que llega al pegar se vuelve un espacio.
 * Un renglón puede empezar con `+` (un teléfono): este texto no sale en ninguna planilla. Quien lo sume a una exportación tiene que neutralizar ahí el primer signo. El texto nunca se interpreta como marcado. La base la copia en `texto_de_parrafos_valido` (0481) y una prueba las compara.
 */
const SIGNOS_DEL_TEXTO_LIBRE = /[@‘•◦▪·…]/gu;
/** Un emoji entero: bandera, tecla (1️⃣), o pictograma con tono y sus uniones. El unidor y el selector solo pasan como parte de uno: un resto suelto no entra. */
const PIEZA = String.raw`(?=\p{Emoji})\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?`;
const EMOJIS = new RegExp(
  String.raw`\p{Regional_Indicator}{2}|[0-9#*]\uFE0F\u20E3|${PIEZA}(?:\u200D${PIEZA})*`,
  "gu",
);
/** Los espacios de cualquier tipo y la tabulación: se juntan en uno solo. */
const ESPACIOS = /[\p{Zs}\t]+/gu;

const SOLO_ESPACIOS = /\p{Zs}+/gu;

/** Lo que queda de un renglón al sacarle lo que el texto libre suma: eso tiene que pasar la lista del catálogo. */
const sinLoSumado = (renglon: string): string =>
  renglon.replace(EMOJIS, "").replace(SIGNOS_DEL_TEXTO_LIBRE, "");

/** Un guion pegado a lo que sigue no es un renglón de lista: «- » sí. */
const guionSinEspacio = (renglon: string): boolean =>
  renglon.charAt(0) === "-" && !renglon.startsWith("- ");

function renglonDelTexto(cruda: string): Resultado<string, MotivoDeTextoInvalido> {
  const renglon = cruda.trim().normalize("NFC").replace(ESPACIOS, " ");
  const resto = sinLoSumado(renglon);
  if (resto !== "" && !soloCaracteresPermitidosDeCatalogo(resto)) return err("CARACTER_PROHIBIDO");
  return guionSinEspacio(renglon) ? err("CARACTER_PROHIBIDO") : ok(renglon);
}

/**
 * Texto de varios párrafos, línea por línea. Los saltos de Windows se unifican, dos o más líneas en blanco quedan en una y los extremos se recortan. El largo se cuenta
 * por carácter, como la base (un emoji simple es uno).
 */
export function textoDelSitioDesdeTexto(texto: string): Resultado<string, MotivoDeTextoInvalido> {
  const maximo = LARGO_MAXIMO_EN_EL_SITIO.texto;
  const lineas: string[] = [];
  for (const cruda of texto.replace(/\r\n?/g, "\n").split("\n")) {
    if (cruda.trim() === "") {
      if (lineas.length > 0 && lineas.at(-1) !== "") lineas.push("");
      continue;
    }
    const r = renglonDelTexto(cruda);
    if (!r.ok) return r;
    lineas.push(r.valor);
  }
  if (lineas.at(-1) === "") lineas.pop();
  const canonico = lineas.join("\n");
  if (canonico === "") return err("VACIO");
  return largoEnCaracteres(canonico) > maximo ? err("DEMASIADO_LARGO") : ok(canonico);
}

/** Letras, números, signos y símbolos: lo único que se puede nombrar en un aviso. */
const SE_VE = /^[\p{L}\p{N}\p{P}\p{S}]$/u;

/** Qué signo hace rechazar un texto del sitio, para poder nombrarlo (DEC-PAN-138). */
export type SignoRechazado = Readonly<{
  /** `null`: es un carácter que no se ve y no se puede nombrar. */
  signo: string | null;
  alEmpezar: boolean;
}>;

/**
 * El primer signo que no pasa, con la MISMA lista que valida el campo (`TEXTO` o un `TITULO`): sirve solo para decir cuál es; quien decide si vale son las funciones
 * de arriba. `null` si el problema es otro (largo, vacío).
 */
export function signoRechazadoEnElSitio(
  texto: string,
  campo: "TEXTO" | "TITULO",
): SignoRechazado | null {
  for (const cruda of texto.normalize("NFC").split(/\r\n?|\n/)) {
    const recortado = cruda.trim();
    const renglon =
      campo === "TEXTO" ? recortado.replace(ESPACIOS, " ") : recortado.replace(SOLO_ESPACIOS, " ");
    for (const signo of campo === "TEXTO" ? sinLoSumado(renglon) : renglon) {
      if (!soloCaracteresPermitidosDeCatalogo(signo))
        return { signo: SE_VE.test(signo) ? signo : null, alEmpezar: false };
    }
    // Con todos sus signos permitidos y aun así rechazado: lo que no va es con qué empieza. La regla la dice la validación, no se repite acá.
    const leido =
      campo === "TEXTO" ? renglonDelTexto(renglon) : linea(renglon, Number.MAX_SAFE_INTEGER);
    if (!leido.ok && leido.error === "CARACTER_PROHIBIDO")
      return { signo: renglon.charAt(0), alEmpezar: true };
  }
  return null;
}
