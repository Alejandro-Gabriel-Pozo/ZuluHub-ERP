/**
 * LA AUTENTICIDAD DE UNA RESPUESTA POR CORREO (tramo 4; 0208; DEC-COM-206). Decide si el correo recibido pasó la verificación DMARC que hizo el servidor que lo recibió, mirando el encabezado `authentication-results`. Función pura: sin reloj, azar ni red.
 * Solo ETIQUETA: la respuesta se guarda igual. FALLA CERRADO: nada es CONFIABLE por omisión.
 *  · CONFIABLE: hay al menos un resultado `dmarc` de un encabezado del servidor receptor esperado y TODOS dicen `pass`.
 *  · DUDOSA: algún resultado `dmarc` del servidor esperado dice `fail`, `none` o `permerror` (aunque otro diga `pass`: ante una contradicción no se confía).
 *  · DESCONOCIDA: no hay servidor esperado configurado, no hay encabezados, ninguno es del servidor esperado, no trae `dmarc` o el resultado no se entendió (incluye `temperror`).
 * Solo cuentan los encabezados cuyo identificador de servidor (lo primero antes del primer `;`) es EXACTAMENTE el esperado: quien manda el correo puede escribir su propio `Authentication-Results`, pero no el identificador del servidor receptor. Los comentarios entre paréntesis
 * se ignoran (no pueden esconder un `dmarc=pass`). Lo que viene de afuera se acota: pocos encabezados y de largo máximo.
 */
export type AutenticidadDeRespuesta = "CONFIABLE" | "DUDOSA" | "DESCONOCIDA";

const MAXIMO_DE_ENCABEZADOS = 5;
const LARGO_MAXIMO_DEL_ENCABEZADO = 2000; // fuente-unica: ajeno — el tope de un encabezado recibido de afuera; no es el límite de ningún dato
const NO_PASA = new Set(["fail", "none", "permerror"]);
const PASA = "pass";
const METODO = "dmarc";
const CODIGO_A = 0x61;
const CODIGO_Z = 0x7a;

const esLetraMinuscula = (caracter: string): boolean => {
  const punto = caracter.codePointAt(0) ?? 0;
  return punto >= CODIGO_A && punto <= CODIGO_Z;
};

/** Saca lo que está entre paréntesis (con anidado); si un paréntesis queda abierto, el resto cuenta como comentario. */
function sinComentarios(texto: string): string {
  let profundidad = 0;
  let salida = "";
  for (const caracter of texto) {
    if (caracter === "(") profundidad += 1;
    else if (caracter === ")") profundidad = Math.max(0, profundidad - 1);
    else if (profundidad === 0) salida += caracter;
  }
  return salida;
}

function idDelServidor(primeraParte: string): string {
  const [id] = primeraParte.trim().split(/\s/u) as [string, ...string[]];
  return id.toLowerCase();
}

/** El resultado de un método `dmarc` en un fragmento («dmarc=pass header.from=…»), o `null` si el fragmento no es de dmarc. Sin resultado legible devuelve «». */
function resultadoDeDmarc(fragmento: string): string | null {
  const texto = fragmento.trim().toLowerCase();
  if (!texto.startsWith(METODO)) return null;
  const despuesDelMetodo = texto.slice(METODO.length).trimStart();
  if (!despuesDelMetodo.startsWith("=")) return null;
  const valor = despuesDelMetodo.slice(1).trimStart();
  let resultado = "";
  for (const caracter of valor) {
    if (!esLetraMinuscula(caracter)) break;
    resultado += caracter;
  }
  return resultado;
}

export function autenticidadDeLaRespuesta(
  encabezados: readonly string[],
  servidorReceptor: string | null,
): AutenticidadDeRespuesta {
  if (servidorReceptor === null) return "DESCONOCIDA";
  const esperado = servidorReceptor.trim().toLowerCase();
  if (esperado === "" || encabezados.length > MAXIMO_DE_ENCABEZADOS) return "DESCONOCIDA";
  const resultados: string[] = [];
  for (const encabezado of encabezados) {
    if (encabezado.length > LARGO_MAXIMO_DEL_ENCABEZADO) return "DESCONOCIDA";
    const [primera, ...resto] = sinComentarios(encabezado).split(";") as [string, ...string[]];
    if (idDelServidor(primera) !== esperado) continue;
    for (const fragmento of resto) {
      const resultado = resultadoDeDmarc(fragmento);
      if (resultado !== null) resultados.push(resultado);
    }
  }
  if (resultados.length === 0) return "DESCONOCIDA";
  if (resultados.some((r) => NO_PASA.has(r))) return "DUDOSA";
  return resultados.every((r) => r === PASA) ? "CONFIABLE" : "DESCONOCIDA";
}
