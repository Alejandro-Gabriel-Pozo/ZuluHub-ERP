import type { Page } from "playwright";
import { expect } from "vitest";
import { violacionesGravesDeAxe } from "./vigilante";

/**
 * La página con la que se rechaza una descarga, en la app construida: el estilo con nonce pasa la política de contenido (si la CSP lo bloqueara, «Volver» no mediría 48 px), no desborda a lo ancho en
 * 390 y 360 ni con letra de 28 px, y axe no encuentra violaciones graves. Deja la pantalla como estaba.
 */
export async function verificarLaPaginaDeRechazo(pagina: Page): Promise<void> {
  const original = pagina.viewportSize() ?? { width: 390, height: 844 };
  for (const [ancho, letra] of [
    [390, "16px"],
    [360, "16px"],
    [360, "28px"],
  ] as const) {
    await pagina.setViewportSize({ width: ancho, height: 800 });
    // El tamaño de letra se pone por CSSOM: la política no admite un atributo `style` escrito.
    await pagina.evaluate((v) => document.documentElement.style.setProperty("font-size", v), letra);
    const medidas = await pagina.evaluate(() => ({
      contenido: document.documentElement.scrollWidth,
      volver: document.querySelector("main a")?.getBoundingClientRect().height ?? 0,
    }));
    expect(medidas.contenido).toBeLessThanOrEqual(ancho);
    expect(medidas.volver).toBeGreaterThanOrEqual(48);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
  }
  await pagina.evaluate(() => document.documentElement.style.removeProperty("font-size"));
  await pagina.setViewportSize(original);
}
