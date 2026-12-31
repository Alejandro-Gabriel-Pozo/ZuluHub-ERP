import type { Page } from "playwright";
import { expect } from "vitest";
import { violacionesGravesDeAxe } from "./vigilante";

/**
 * La página con la que se rechaza una descarga, en la app construida: el estilo con nonce pasa la política de contenido (si la CSP lo bloqueara, «Volver» no mediría 48 px), no desborda a lo ancho en
 * 390 y 360 ni con letra de 28 px, y axe no encuentra violaciones graves, tampoco con el equipo en modo oscuro (contraste). Deja la pantalla como estaba.
 */
export async function verificarLaPaginaDeRechazo(pagina: Page): Promise<void> {
  const original = pagina.viewportSize() ?? { width: 390, height: 844 };
  for (const [ancho, letra, colorScheme] of [
    [390, "16px", "light"],
    [360, "16px", "light"],
    [360, "28px", "light"],
    [390, "16px", "dark"],
    [360, "16px", "dark"],
    [1280, "16px", "dark"],
  ] as const) {
    await pagina.emulateMedia({ colorScheme });
    await pagina.setViewportSize({ width: ancho, height: 800 });
    // El tamaño de letra se pone por CSSOM: la política no admite un atributo `style` escrito.
    await pagina.evaluate(`document.documentElement.style.fontSize = "${letra}"`);
    const medidas = await pagina.evaluate<{ contenido: number; volver: number }>(
      `({ contenido: document.documentElement.scrollWidth, volver: document.querySelector("main a").getBoundingClientRect().height })`,
    );
    expect(medidas.contenido).toBeLessThanOrEqual(ancho);
    expect(medidas.volver).toBeGreaterThanOrEqual(48);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
  }
  await pagina.evaluate(`document.documentElement.style.fontSize = ""`);
  await pagina.emulateMedia({ colorScheme: null });
  await pagina.setViewportSize(original);
}
