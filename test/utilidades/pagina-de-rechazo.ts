/**
 * Lee la página con la que se rechaza una descarga (`respuestaDeErrorDeDescarga`): su título, sus párrafos (el motivo y, si la hay, la referencia) y a dónde vuelve «Volver». Lee el HTML tal
 * como sale, sin navegador; si la forma no es la esperada, falla.
 */
const sinEscapes = (t: string): string =>
  t.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");

export async function leerLaPaginaDeRechazo(respuesta: Response) {
  const tipo = respuesta.headers.get("Content-Type");
  if (tipo !== "text/html; charset=utf-8") throw new Error(`no es la página de rechazo: ${tipo}`);
  const html = await respuesta.text();
  const titulo = /<h1>(.*?)<\/h1>/s.exec(html)?.[1];
  const enlace = /<a href="([^"]*)">/.exec(html)?.[1];
  if (titulo === undefined || enlace === undefined) {
    throw new Error("a la página de rechazo le falta el título o el enlace");
  }
  const parrafos = [...html.matchAll(/<p>(?!<a )(.*?)<\/p>/gs)].map((m) => sinEscapes(m[1] ?? ""));
  return { html, titulo: sinEscapes(titulo), parrafos, volver: sinEscapes(enlace) };
}
