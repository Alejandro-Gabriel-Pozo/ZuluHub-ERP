import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { desbordeHorizontal } from "./ancho";

/**
 * El control de «la página no se corre de costado» en Chromium real, en un teléfono y sin la app. Previene que se
 * debilite en silencio: ya pasó que comparaba contra un ancho que crecía con el contenido y no atrapaba nada.
 */
const pantalla = (cuerpo: string) =>
  `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0;font:16px monospace}</style>${cuerpo}`;

describe("desborde horizontal", () => {
  let navegador: Browser;
  let pagina: Page;

  beforeAll(async () => {
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch(
      ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable },
    );
    const contexto = await navegador.newContext({
      viewport: { width: 360, height: 800 },
      isMobile: true,
    });
    pagina = await contexto.newPage();
  });
  afterAll(async () => {
    await navegador?.close();
  });

  it("lo que se pasa de ancho se mide, aunque el teléfono agrande la ventana", async () => {
    await pagina.setContent(pantalla('<div style="width:500px;height:10px"></div>'));
    expect(await desbordeHorizontal(pagina)).toBe(140);
  });

  it("lo que entra justo y con una tipografía más ancha se pasaría, se mide; y la página queda como estaba", async () => {
    // 35 letras sin cortes en una fuente de ancho fijo: entran en 360 px, y separadas no.
    await pagina.setContent(pantalla(`<span style="white-space:nowrap">${"m".repeat(35)}</span>`));
    const ancho = () => pagina.evaluate<number>("document.documentElement.scrollWidth");
    expect(await ancho()).toBe(360);
    expect(await desbordeHorizontal(pagina)).toBeGreaterThan(0);
    expect(await ancho()).toBe(360);
  });

  it("lo que entra con holgura no se marca", async () => {
    await pagina.setContent(pantalla("<p>Corte de pelo</p>"));
    expect(await desbordeHorizontal(pagina)).toBe(0);
  });
});
