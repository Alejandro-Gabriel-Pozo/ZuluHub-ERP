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
const linea = (texto: string, maximo: number) =>
  textoDeUnaLineaDesdeTexto(texto, { maximo, exigirUnaLetra: false, conSignosDeCatalogo: true });

export function encabezadoDelSitioDesdeTexto(
  texto: string,
): Resultado<string, MotivoDeTextoInvalido> {
  return linea(texto, 60);
}

export function tituloDeLasSucursalesDesdeTexto(
  texto: string,
): Resultado<string, MotivoDeTextoInvalido> {
  return linea(texto, 60);
}

/**
 * Texto de varios párrafos: cada línea pasa por la MISMA lista de permitidos que una línea suelta (sin HTML, sin controles, sin empezar con `+` o `-`). Los saltos de
 * Windows se unifican, dos o más líneas en blanco quedan en una y los extremos se recortan. Solo texto: nunca se interpreta como marcado.
 */
export function textoDelSitioDesdeTexto(texto: string): Resultado<string, MotivoDeTextoInvalido> {
  const maximo = 1500;
  const lineas: string[] = [];
  for (const cruda of texto.replace(/\r\n?/g, "\n").split("\n")) {
    if (cruda.trim() === "") {
      if (lineas.length > 0 && lineas.at(-1) !== "") lineas.push("");
      continue;
    }
    const r = linea(cruda, maximo);
    if (!r.ok) return r;
    lineas.push(r.valor);
  }
  if (lineas.at(-1) === "") lineas.pop();
  const canonico = lineas.join("\n");
  if (canonico === "") return err("VACIO");
  return largoEnCaracteres(canonico) > maximo ? err("DEMASIADO_LARGO") : ok(canonico);
}

/** Qué signo hace rechazar un texto del sitio, para poder nombrarlo (DEC-PAN-138). */
export type SignoRechazado = Readonly<{ signo: string; alEmpezar: boolean }>;

/** Letras, números, signos y símbolos: lo único que se puede nombrar en un aviso. */
const SE_VE = /^[\p{L}\p{N}\p{P}\p{S}]$/u;

/**
 * El primer signo que no pasa, línea por línea y con la MISMA lista que valida: sirve solo para decir cuál es; quien decide si el texto vale son las funciones de arriba.
 * `null` si el problema es otro (largo, vacío) o si es un carácter que no se ve y no se puede nombrar.
 */
export function signoRechazadoEnElSitio(texto: string): SignoRechazado | null {
  for (const cruda of texto.normalize("NFC").split(/\r\n?|\n/)) {
    const renglon = cruda.trim();
    for (const signo of renglon) {
      if (SE_VE.test(signo) && !soloCaracteresPermitidosDeCatalogo(signo))
        return { signo, alEmpezar: false };
    }
    // Con todos sus signos permitidos y aun así rechazado: lo que no va es con qué empieza. La regla la dice la validación, no se repite acá.
    const leido = linea(renglon, Number.MAX_SAFE_INTEGER);
    if (!leido.ok && leido.error === "CARACTER_PROHIBIDO")
      return { signo: renglon.charAt(0), alEmpezar: true };
  }
  return null;
}
