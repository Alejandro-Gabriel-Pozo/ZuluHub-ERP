import {
  CODIGOS_PUBLICOS,
  type ErrorPublico,
} from "../../../src/capacidades/experiencia/respuesta";
import { texto } from "../../../src/capacidades/vocabulario/vocabulario";
import { escaparHtml } from "../../../src/primitivas/texto/escapar-html";
import { nonceDelPedido } from "../servidor/pedido";
import type { OrigenDeLaDescarga } from "./origenes-de-descarga";

/**
 * Lo que sale de una descarga (Excel o PDF) que no se pudo hacer: una página mínima con el título de la pantalla de donde salió, el TEXTO del motivo (el del catálogo, el mismo que ve la
 * pantalla) y «Volver», con el estado HTTP de su código (DEC-PAN-122: nunca un JSON ni un código técnico). Un fallo inesperado agrega su referencia `PD-…`. Sin detalle y sin lo que el cliente
 * escribió; sin scripts; el único estilo lleva el nonce del pedido (la política de contenido no admite otro). Nunca se cachea. Una regla, un lugar: todas las descargas lo usan, y ninguna
 * compila sin decir de dónde salió.
 * Previene: una descarga rechazada que deja a la persona en una página sin título ni salida. Chequeo: `test/web/*-descarga.test.ts` y el recorrido del libro IVA (estilo aplicado en la app construida).
 */
// Sin `color-scheme`: la página queda siempre clara (con «dark» a medias, «Volver» salía lila claro sobre blanco y no se leía).
const ESTILO = [
  "body{margin:0;font-family:system-ui,sans-serif;line-height:1.5}",
  "main{max-width:40rem;margin:0 auto;padding:1rem;overflow-wrap:anywhere}",
  "a{display:inline-flex;align-items:center;min-height:3rem;min-width:3rem;padding:0 1rem;border:2px solid currentColor;border-radius:0.5rem;font-weight:600}",
].join("");

export async function respuestaDeErrorDeDescarga(
  error: ErrorPublico,
  origen: OrigenDeLaDescarga,
): Promise<Response> {
  const titulo = escaparHtml(texto({}, origen.titulo));
  const nonce = await nonceDelPedido();
  const parrafos = [texto({}, error.clave, error.parametros)];
  if (error.referencia !== undefined) {
    parrafos.push(texto({}, "error.referencia", { referencia: error.referencia }));
  }
  const cuerpo = [
    "<!doctype html>",
    '<html lang="es-AR">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="robots" content="noindex">',
    `<title>${titulo}</title>`,
    // Sin un nonce válido no se escribe el estilo: la política lo bloquearía igual y la página se lee sin él.
    ...(nonce === null ? [] : [`<style nonce="${nonce}">${ESTILO}</style>`]),
    "</head>",
    "<body>",
    "<main>",
    `<h1>${titulo}</h1>`,
    ...parrafos.map((p) => `<p>${escaparHtml(p)}</p>`),
    // La ruta sale de `origenes-de-descarga.ts`: una fija, con a lo sumo un identificador o dos fechas de forma comprobada.
    `<p><a href="${escaparHtml(origen.volver)}">${escaparHtml(texto({}, "ventas.ticket.volver"))}</a></p>`,
    "</main>",
    "</body>",
    "</html>",
  ].join("\n");
  return new Response(cuerpo, {
    status: CODIGOS_PUBLICOS[error.codigo].estadoHttp,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
