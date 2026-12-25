import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";

/**
 * El aviso de datos sin guardar en «Nueva compra», en la app REAL construida: con algo escrito, la flecha «‹ Volver» no saca de la pantalla sin preguntar. Lo que no ven las pruebas de componentes:
 * la flecha del armazón y el formulario son piezas separadas que acá conviven de verdad.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido del aviso de datos sin guardar (compras)", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let pagina: Page;

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["compras"],
      activarModulosEnDesarrollo: true,
    });
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
    const contexto = await navegador.newContext({ ignoreHTTPSErrors: true });
    await contexto.addCookies([...mundo.cookies]);
    pagina = await contexto.newPage();
  });
  afterAll(async () => {
    await navegador?.close();
    await mundo?.cerrar();
  });

  it("sin escribir nada «Volver» sale directo; con un número de remito pregunta, y «Seguir editando» lo conserva", async () => {
    const volver = () => pagina.getByRole("link", { name: "Volver", exact: true });
    const abrir = async () => {
      await pagina.goto(`${mundo.url}/compras/nueva`);
      await pagina.waitForLoadState("networkidle");
    };
    await abrir();
    await volver().click();
    await pagina.waitForURL(`${mundo.url}/compras`);

    await abrir();
    const numero = pagina.getByLabel("Número");
    await numero.fill("123");
    await volver().click();
    await pagina.getByRole("heading", { name: "Hay cambios sin guardar" }).waitFor();
    await pagina.getByRole("button", { name: "Seguir editando" }).click();
    expect(new URL(pagina.url()).pathname).toBe("/compras/nueva");
    expect(await numero.inputValue()).toBe("123");
    await volver().click();
    await pagina.getByRole("button", { name: "Salir sin guardar" }).click();
    await pagina.waitForURL(`${mundo.url}/compras`);
  });
});
