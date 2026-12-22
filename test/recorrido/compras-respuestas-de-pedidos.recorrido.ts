import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { abrirAreaDelMenu } from "./apoyo/menu";

/** «Respuestas a los pedidos de pago» en la app REAL: se llega desde el menú de Compras y, sin respuestas, dice «Sin resultados», sin romper en el navegador. */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de «Respuestas a los pedidos de pago»", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "clientes", "compras"],
      activarModulosEnDesarrollo: true,
    });
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
    contexto = await navegador.newContext({ ignoreHTTPSErrors: true });
    await contexto.addCookies([...mundo.cookies]);
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
  });
  afterAll(async () => {
    await navegador?.close();
    await mundo?.cerrar();
  });

  it("se llega desde el menú de Compras y la lista vacía dice «Sin resultados»", async () => {
    await pagina.goto(`${mundo.url}/compras`);
    await pagina.waitForLoadState("networkidle");
    await abrirAreaDelMenu(pagina, "Compras");
    const entrada = pagina
      .getByRole("navigation", { name: "Navegación principal" })
      .getByRole("link", { name: "Respuestas a los pedidos de pago", exact: true });
    await entrada.waitFor();
    await entrada.click();
    await pagina.waitForURL("**/compras/pedidos-de-pago/respuestas");
    await pagina.getByRole("heading", { name: "Respuestas a los pedidos de pago" }).waitFor();
    await pagina.getByText("Sin resultados").waitFor();
    // Entrando directo por la dirección se ve lo mismo (en otra pestaña, sin navegaciones en vuelo).
    const otra = await contexto.newPage();
    await otra.goto(`${mundo.url}/compras/pedidos-de-pago/respuestas`);
    await otra.getByText("Sin resultados").waitFor();
    await otra.close();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });
});
