import type { BrowserContext, Page } from "playwright";
import { expect } from "vitest";
import { vigilar, type Vigilante } from "./vigilante";

/**
 * Toca y espera la respuesta COMPLETA de la acción de servidor de la pantalla actual. `networkidle` no sirve para esperarla (no hay documento nuevo y ese estado ya estaba alcanzado), y consultar la base avisa que se
 * guardó, no que la respuesta terminó: navegar en ese momento compite con la redirección en vuelo y falla con `net::ERR_ABORTED` (caso real: #1090, arreglado en #1101).
 */
export async function esperarLaAccion(pagina: Page, tocar: () => Promise<void>): Promise<void> {
  const ruta = new URL(pagina.url()).pathname;
  // `Promise.all` atiende las dos promesas: si el toque falla, la espera de la respuesta no queda suelta como un error aparte del recorrido.
  const [respuesta] = await Promise.all([
    pagina.waitForResponse(
      (r) => r.request().method() === "POST" && new URL(r.url()).pathname === ruta,
    ),
    tocar(),
  ]);
  expect(await respuesta.finished()).toBeNull();
}

/**
 * Una pestaña nueva de la misma sesión para releer lo guardado: ahí no hay ninguna navegación en vuelo que corte el `goto`. La pestaña anterior queda abierta y el vigilante devuelto junta lo de las dos, así no
 * se pierde ningún error del navegador.
 */
export async function otraPestana(
  contexto: BrowserContext,
  vigilante: Vigilante,
  hostPropio: string,
): Promise<{ pagina: Page; vigilante: Vigilante }> {
  const pagina = await contexto.newPage();
  const suyo = await vigilar(pagina, hostPropio);
  return { pagina, vigilante: { tomar: () => [...vigilante.tomar(), ...suyo.tomar()] } };
}
