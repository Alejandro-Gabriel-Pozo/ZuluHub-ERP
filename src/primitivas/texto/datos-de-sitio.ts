import { largoEnCaracteres } from "../contacto/una-linea";
import { err, ok, type Resultado } from "../resultado/resultado";
import { textoDeUnaLineaDesdeTexto, type MotivoDeTextoInvalido } from "./texto-de-una-linea";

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
