import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * Un negocio SIN comandas ni vidriera (una barbería): la ficha y el alta de producto no piden nombre de cocina ni
 * nada de la carta, la sección se llama «Sección», y guardar NO borra lo que hubiera guardado. Se corre en un teléfono.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido: producto sin cocina ni carta (móvil)", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;

  const ir = async (ruta: string) => {
    await pagina.goto(`${mundo.url}${ruta}`);
    await pagina.waitForLoadState("networkidle");
  };

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo"],
      activarModulosEnDesarrollo: true,
    });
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

  const sinCocinaNiCarta = async () => {
    expect(await pagina.getByLabel("Nombre de cocina").count()).toBe(0);
    expect(await pagina.getByLabel("Sección de la carta").count()).toBe(0);
    expect(await pagina.getByLabel("Dirección de la imagen").count()).toBe(0);
    expect(await pagina.getByLabel("Mostrar en la carta").count()).toBe(0);
    await pagina.getByLabel("Sección", { exact: true }).waitFor();
  };

  it("se da de alta, se guarda la ficha y el nombre de cocina que había sigue guardado", async () => {
    await ir("/catalogo/productos/nuevo");
    await sinCocinaNiCarta();
    await pagina.getByLabel("Nombre", { exact: true }).pressSequentially("Corte de pelo");
    await pagina.getByLabel("Alícuota de IVA").selectOption({ label: "21 %" });
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await pagina.waitForURL(/\/catalogo\/productos\/[0-9a-f-]{36}/);
    await pagina.waitForLoadState("networkidle");
    await sinCocinaNiCarta();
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
    await pagina.evaluate(`document.documentElement.style.fontSize = ""`);
    await pagina.setViewportSize({ width: 390, height: 844 });
    const capturas = process.env["PEDERNAL_CAPTURAS"];
    if (capturas !== undefined && capturas !== "") {
      await pagina.screenshot({ path: `${capturas}/ficha-sin-cocina.png`, fullPage: true });
    }

    // Lo que hubiera guardado de antes (un negocio que apagó comandas).
    const c = mundo.mundo.dueno;
    await c.query("update producto set nombre_de_cocina = 'Corte corto' where empresa_id = $1", [
      mundo.empresa,
    ]);
    await ir(new URL(pagina.url()).pathname);
    await pagina.getByLabel("Nombre", { exact: true }).fill("Corte clásico");
    // Doble toque en «Guardar»: queda un solo cambio y no se pierde nada.
    await pagina.getByRole("button", { name: "Guardar" }).dblclick();
    await pagina.waitForURL(/guardado=1/);
    const { rows } = await c.query<{ nombre: string; nombre_de_cocina: string | null }>(
      "select nombre, nombre_de_cocina from producto where empresa_id = $1",
      [mundo.empresa],
    );
    expect(rows).toEqual([{ nombre: "Corte clásico", nombre_de_cocina: "Corte corto" }]);
    expect(vigilante.tomar()).toEqual([]);
  });
});
