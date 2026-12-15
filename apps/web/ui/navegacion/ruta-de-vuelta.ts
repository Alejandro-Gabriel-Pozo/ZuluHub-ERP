/**
 * Adónde vuelve una pantalla que otra mandó a buscar algo (DEC-RES-048): `/clientes/nuevo?volver=<ruta>` vuelve a la ruta propia que lo pidió, con el id de lo creado. La dirección la manda el navegador,
 * así que es un dato hostil: solo pasa una ruta RELATIVA INTERNA escrita con el conjunto permitido de abajo; cualquier otra cosa se ignora (sin error) y la pantalla vuelve a donde siempre. Pura: sin
 * Next ni servidor. Una sola función para todas las pantallas que acepten un `volver`.
 *
 * LISTA DE PERMITIDOS (dueño, 2026-11-06: se declara lo que pasa): empieza con UNA sola `/`; el resto, letras y dígitos ASCII y `- . _ ~ / ? & = % +` (lo que escribe `URLSearchParams`); hasta
 * `LARGO_MAXIMO_DE_LA_RUTA_DE_VUELTA` caracteres. Por eso no pasan: esquema (`https://…`, `javascript:`), `//` en ningún lado, `\`, `@`, `:`, espacios, controles ni saltos de línea, `#`, y letras de otros
 * alfabetos. Además se rechaza lo que el conjunto deja pasar y es una evasión: segmentos `.` o `..` en el camino y las barras, la barra invertida o el punto escritos con `%2f`, `%5c` y `%2e`.
 * Ejemplos que pasan: `/reservas/vincular-cliente?reservaId=4f1c…`. Se rechazan: `//evil.com`, `/\evil.com`, `https://x`, `javascript:alert(1)`, `/%2F%2Fevil`, `/a/../..`, `/a b`, `/a\n`, ``.
 * Previene: una redirección abierta («Guardar» llevaría a quien siguiera un enlace armado a un sitio ajeno). Chequeo: `test/web/ruta-de-vuelta.test.ts`.
 */
export const LARGO_MAXIMO_DE_LA_RUTA_DE_VUELTA = 256;
const PERMITIDA = /^\/[A-Za-z0-9\-._~/?&=%+]*$/;
const CODIFICADO_PELIGROSO = /%(?:2f|5c|2e)/i;

/** La ruta de vuelta si es una ruta interna permitida; `null` si no (se ignora). */
export function rutaDeVueltaValida(candidata: unknown): string | null {
  if (typeof candidata !== "string" || candidata.length > LARGO_MAXIMO_DE_LA_RUTA_DE_VUELTA) {
    return null;
  }
  if (!PERMITIDA.test(candidata) || candidata.includes("//")) return null;
  if (CODIFICADO_PELIGROSO.test(candidata)) return null;
  const camino = candidata.split("?", 1)[0] ?? "";
  if (camino.split("/").some((segmento) => segmento === "." || segmento === "..")) return null;
  return candidata;
}

/** La ruta de vuelta con el id de lo creado: `<volver>?parteId=<id>`, o `&parteId=<id>` si ya tenía consulta. */
export function volverCon(volver: string, clave: string, id: string): string {
  return `${volver}${volver.includes("?") ? "&" : "?"}${clave}=${encodeURIComponent(id)}`;
}
