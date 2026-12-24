import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { productoDeBase } from "../integracion/catalogo-apoyo";
import { abrirElMenuLateral } from "./apoyo/menu";
import { armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";

/**
 * «VOLVER» de punta a punta en la app REAL construida (DEC-PAN-132): se entra por el menú, se baja a una pantalla y la flecha junto al título sube de a un paso. También al CARGAR la dirección
 * directamente (la app reescribe las rutas por subdominio: el destino tiene que salir de la dirección que ve la persona).
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de «Volver» (todas las áreas)", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let pagina: Page;
  let productoId: string;

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["caja", "catalogo", "compras", "stock", "facturacion", "clientes", "presupuestos"],
      activarModulosEnDesarrollo: true,
    });
    productoId = await productoDeBase(mundo.mundo.dueno, mundo.empresa, {
      nombre: "Milanesa a la napolitana",
      clase: "VENDIBLE",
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

  const porElMenu = async (href: string) => {
    await abrirElMenuLateral(pagina);
    const entrada = pagina
      .getByRole("navigation", { name: "Navegación principal" })
      .locator(`a[href="${href}"]`);
    await entrada.waitFor({ state: "attached" });
    await entrada.dispatchEvent("click");
    await pagina.waitForURL(`${mundo.url}${href}`);
  };
  const volver = () => pagina.getByRole("link", { name: "Volver", exact: true });
  const volverA = async (ruta: string) => {
    await volver().click();
    await pagina.waitForURL(`${mundo.url}${ruta}`);
  };

  it("caja: de «Cuenta» a «Cajas» y «Volver» regresa a Cuenta", async () => {
    await pagina.goto(`${mundo.url}/cuenta`);
    await pagina.getByRole("link", { name: "Cajas", exact: true }).click();
    await pagina.waitForURL(`${mundo.url}/caja/cajas`);
    await volverA("/cuenta");
    expect(await volver().count()).toBe(0);
  });

  it("catálogo: menú → lista → ficha → precios, y «Volver» sube de a un paso", async () => {
    await porElMenu("/catalogo/productos");
    expect(await volver().count()).toBe(0);
    await pagina.getByRole("link", { name: "Milanesa a la napolitana" }).click();
    await pagina.waitForURL(`${mundo.url}/catalogo/productos/${productoId}`);
    await pagina.getByRole("link", { name: "Precios", exact: true }).click();
    await pagina.waitForURL(`${mundo.url}/catalogo/productos/${productoId}/precios`);
    await volverA(`/catalogo/productos/${productoId}`);
    await volverA("/catalogo/productos");
  });

  it("catálogo: en «Nueva sección» queda una sola flecha, la del título, y vuelve a la lista", async () => {
    await porElMenu("/catalogo/secciones");
    await pagina.getByRole("link", { name: "Nueva sección", exact: true }).click();
    await pagina.waitForURL(`${mundo.url}/catalogo/secciones/nueva`);
    await volver().waitFor();
    expect(await pagina.getByRole("link", { name: /Volver/ }).count()).toBe(1);
    await volverA("/catalogo/secciones");
  });

  it("compras: menú → lista → «Nueva compra» y «Volver» regresa a la lista", async () => {
    await porElMenu("/compras");
    await pagina.getByRole("link", { name: "Nueva compra", exact: true }).click();
    await pagina.waitForURL(`${mundo.url}/compras/nueva`);
    await volverA("/compras");
  });

  it("cuenta: de «Cuenta» a «Usuarios» y «Volver» regresa a Cuenta", async () => {
    await pagina.goto(`${mundo.url}/cuenta`);
    await pagina.locator('a[href="/cuenta/usuarios"]').first().click();
    await pagina.waitForURL(`${mundo.url}/cuenta/usuarios`);
    await volverA("/cuenta");
  });

  it("stock: desde Existencias se entra a «Entrada» y «Volver» va a Movimientos, su padre fijo", async () => {
    await porElMenu("/stock/existencias");
    await pagina.getByRole("link", { name: "Entrada", exact: true }).click();
    await pagina.waitForURL(`${mundo.url}/stock/movimientos/entrada`);
    await volverA("/stock/movimientos");
  });

  it("presupuestos: menú → lista → «Nuevo presupuesto» y «Volver» regresa a la lista", async () => {
    await porElMenu("/presupuestos");
    await pagina.getByRole("link", { name: "Nuevo presupuesto", exact: true }).click();
    await pagina.waitForURL(`${mundo.url}/presupuestos/nuevo`);
    await volverA("/presupuestos");
  });

  it("al cargar la dirección directamente, la flecha ya viene con el destino correcto", async () => {
    const respuesta = await pagina.goto(`${mundo.url}/catalogo/productos/${productoId}/precios`);
    expect(await respuesta?.text()).toContain(`href="/catalogo/productos/${productoId}"`);
    expect(await volver().getAttribute("href")).toBe(`/catalogo/productos/${productoId}`);
  });
});
