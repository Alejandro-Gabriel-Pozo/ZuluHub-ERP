import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { abrirAreaDelMenu } from "./apoyo/menu";

/**
 * Un negocio SIN vidriera (una barbería): el menú no tiene el encabezado «Carta», la ficha de familia no
 * pregunta nada de la carta, y guardar NO borra lo que hubiera guardado. Se corre en un teléfono.
 */
const base = inject("baseDePruebas");
const FAMILIA = "0d0d0d0d-1111-4222-8333-444444444442";

describe.skipIf(base === null)("recorrido: menú y familia sin carta (móvil)", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo"],
      activarModulosEnDesarrollo: true,
    });
    await mundo.mundo.dueno.query(
      "insert into familia_de_producto (id, empresa_id, nombre, nombre_clave, agrupar_en_vidriera) values ($1, $2, 'Cortes', 'cortes', true)",
      [FAMILIA, mundo.empresa],
    );
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
    contexto = await navegador.newContext({
      ignoreHTTPSErrors: true,
      viewport: { width: 390, height: 844 },
      isMobile: true,
    });
    await contexto.addCookies([...mundo.cookies]);
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
  });
  afterAll(async () => {
    await navegador?.close();
    await mundo?.cerrar();
  });

  it("por el menú no hay «Carta»; la ficha se guarda con doble toque y lo de la carta sigue como estaba", async () => {
    await pagina.goto(`${mundo.url}/cuenta`);
    await pagina.waitForLoadState("networkidle");
    const menu = await abrirAreaDelMenu(pagina, "Catálogo");
    expect(await menu.getByText("Carta", { exact: true }).count()).toBe(0);
    await menu.locator('a[href="/catalogo/familias"]').dispatchEvent("click");
    await pagina.waitForURL(`${mundo.url}/catalogo/familias`);
    await pagina.getByRole("link", { name: "Cortes" }).click();
    await pagina.waitForURL(new RegExp(`/catalogo/familias/${FAMILIA}$`));
    await pagina.waitForLoadState("networkidle");
    expect(await pagina.getByLabel("Agrupar en la carta").count()).toBe(0);
    expect(await pagina.getByText("Cómo se muestra en la carta").count()).toBe(0);

    await pagina.getByLabel("Mayor precio primero").check();
    await pagina.getByRole("button", { name: "Guardar", exact: true }).dblclick();
    await expect
      .poll(
        async () =>
          (
            await mundo.mundo.dueno.query<{
              agrupar_en_vidriera: boolean;
              mayor_precio_primero: boolean;
            }>(
              "select agrupar_en_vidriera, mayor_precio_primero from familia_de_producto where id = $1",
              [FAMILIA],
            )
          ).rows[0],
      )
      .toEqual({ agrupar_en_vidriera: true, mayor_precio_primero: true });
    await pagina.waitForLoadState("networkidle");

    for (const [ancho, letra] of [
      [390, "16px"],
      [360, "16px"],
      [360, "28px"],
    ] as const) {
      await pagina.setViewportSize({ width: ancho, height: 800 });
      await pagina.evaluate(`document.documentElement.style.fontSize = "${letra}"`);
      expect(
        await pagina.evaluate<boolean>("document.documentElement.scrollWidth <= window.innerWidth"),
      ).toBe(true);
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    }
    expect(vigilante.tomar()).toEqual([]);
  });
});
