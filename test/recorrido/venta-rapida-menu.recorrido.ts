import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { abrirElMenuLateral } from "./apoyo/menu";

/**
 * LA BARRA «VER CUENTA» NO TAPA EL MENÚ, en la app REAL y en un celular (390 px): en «Venta rápida» la barra fija de la venta queda al pie y el menú lateral
 * se abre con su botón y se puede tocar para salir (antes, con la barra inferior del menú, la tapaba y la persona no podía salir de la pantalla).
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de Venta rápida en el celular", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let pagina: Page;

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "caja", "ventas"],
      activarModulosEnDesarrollo: true,
    });
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
    const contexto = await navegador.newContext({
      ignoreHTTPSErrors: true,
      viewport: { width: 390, height: 780 },
    });
    await contexto.addCookies([...mundo.cookies]);
    pagina = await contexto.newPage();
  });
  afterAll(async () => {
    await navegador?.close();
    await mundo?.cerrar();
  });

  it("«Ver cuenta» queda pegada al pie de la pantalla y el menú lateral se abre y se puede tocar para salir", async () => {
    await pagina.goto(`${mundo.url}/ventas/venta-rapida`);
    const verCuenta = pagina.getByRole("button", { name: /Ver cuenta/ });
    await verCuenta.waitFor();
    const barra = await verCuenta.boundingBox();
    const alto = pagina.viewportSize()?.height ?? 0;
    expect(barra).not.toBeNull();
    if (barra === null) return;
    // La barra de la venta termina donde termina la pantalla: nada la pisa por debajo (ya no hay menú inferior).
    expect(alto - (barra.y + barra.height)).toBeGreaterThanOrEqual(0);
    expect(alto - (barra.y + barra.height)).toBeLessThanOrEqual(24);
    // El menú se abre con su botón y se puede tocar (no hay nada encima): «Inicio» lleva a la raíz.
    const menu = await abrirElMenuLateral(pagina);
    await menu.getByRole("link", { name: "Inicio", exact: true }).click({ timeout: 10_000 });
    await pagina.waitForURL(`${mundo.url}/`);
  });
});
