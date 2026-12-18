/**
 * Adónde se vuelve después de cambiar de sucursal desde la barra (dueño, 02/12/2026, maqueta «Sucursal en la barra»): a la MISMA pantalla si es una del menú; si estaba en el detalle de algo de
 * la sucursal anterior (un ticket, un comprobante), a la lista de esa área (el detalle no existe en la otra sucursal); y a «/» si no se reconoce. La dirección la manda el navegador, así que
 * nunca se usa tal cual: solo sale una ruta de la lista de pantallas conocidas del menú (o un prefijo suyo por segmentos). Pura: sin Next ni servidor.
 * Previene: una redirección abierta («//sitio-ajeno», «https://…», «/\sitio») o un «no encontrado» tras cambiar. Chequeo: `ruta-de-retorno.test.ts`.
 */
const SOLO_RUTA = /^\/[A-Za-z0-9\-_.~/]*$/;
/** Borde: la ruta que manda el navegador al cambiar de sucursal. Solo sale una ruta conocida del menú, así que no necesita más de 256 (a propósito distinto del 512 de `capacidades/experiencia/ruta-de-retorno.ts`: otro borde, no se unifican). */
const LARGO_MAXIMO_DE_LA_RUTA_AL_CAMBIAR_DE_SUCURSAL = 256;
const INICIO = "/";
// La puerta de «Elegir sucursal» no es un destino al que volver: elegida la sucursal, se sigue por el Inicio.
const PUERTA = "/sucursal";

/** La ruta sin consulta ni ancla ni barra final; `null` si lo que llegó no es una ruta interna simple. */
function normalizada(pedida: unknown): readonly string[] | null {
  if (
    typeof pedida !== "string" ||
    pedida.length === 0 ||
    pedida.length > LARGO_MAXIMO_DE_LA_RUTA_AL_CAMBIAR_DE_SUCURSAL
  )
    return null;
  if (!SOLO_RUTA.test(pedida) || pedida.includes("//")) return null;
  const segmentos = pedida.split("/").filter((s) => s !== "");
  return segmentos.some((s) => s === "." || s === "..") ? null : segmentos;
}

const sinConsulta = (href: string): string => href.split(/[?#]/, 1)[0] ?? "";

/** Las rutas de pantalla que el menú declara, sin consulta y sin repetir. */
export function rutasConocidas(hrefs: readonly string[]): readonly string[] {
  return [...new Set(hrefs.map(sinConsulta).filter((h) => h.startsWith("/") && h !== INICIO))];
}

export function rutaTrasCambiarDeSucursal(pedida: unknown, conocidas: readonly string[]): string {
  const segmentos = normalizada(pedida);
  if (segmentos === null || segmentos.length === 0) return INICIO;
  const ruta = `/${segmentos.join("/")}`;
  if (ruta === PUERTA) return INICIO;
  let mejor = INICIO;
  let mejorLargo = 0;
  for (const conocida of conocidas) {
    const propios = conocida.split("/").filter((s) => s !== "");
    const esPrefijo = propios.length > 0 && propios.every((s, i) => segmentos[i] === s);
    if (esPrefijo && propios.length > mejorLargo) {
      mejor = `/${propios.join("/")}`;
      mejorLargo = propios.length;
    }
  }
  return mejor;
}
