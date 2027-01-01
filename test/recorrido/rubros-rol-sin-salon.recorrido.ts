import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * La ficha de un rol en un negocio que apagó «salon»: sus casillas no se dibujan y guardar otra cosa NO le
 * saca al rol los permisos de salón que ya tenía. Se corre en un teléfono.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido: rol sin salón (móvil)", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;

  const ir = async (ruta: string) => {
    await pagina.goto(`${mundo.url}${ruta}`);
    await pagina.waitForLoadState("networkidle");
  };
  const acciones = async () =>
    (
      await mundo.mundo.dueno.query<{ acciones: string[] }>(
        "select v.acciones from version_de_rol v join rol_de_empresa r on r.id = v.rol_id and r.empresa_id = v.empresa_id where r.empresa_id = $1 and r.nombre = 'Encargado' order by v.numero desc limit 1",
        [mundo.empresa],
      )
    ).rows[0]?.acciones ?? [];
  const casillas = () => pagina.getByRole("group", { name: "Salón" }).getByRole("checkbox");

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["salon"],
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

  it("el permiso de salón sigue en el rol después de apagar salón y guardar otra casilla", async () => {
    await ir("/cuenta/roles/nuevo");
    await pagina.getByLabel("Nombre").fill("Encargado");
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await pagina.waitForURL(/\/cuenta\/roles\/[0-9a-f-]{36}$/);
    await pagina.waitForLoadState("networkidle");
    const ruta = new URL(pagina.url()).pathname;

    await casillas().and(pagina.locator(":not([disabled])")).first().check();
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await expect.poll(async () => (await acciones()).length).toBeGreaterThan(0);
    const deSalon = await acciones();

    await mundo.mundo.dueno.query(
      "update modulo_de_empresa set activo = false where empresa_id = $1 and modulo = 'salon'",
      [mundo.empresa],
    );
    await ir(ruta);
    expect(await casillas().count()).toBe(0);
    await pagina.getByRole("checkbox", { name: /Invitar usuarios/ }).check();
    await pagina.getByRole("button", { name: "Guardar" }).dblclick();
    await expect.poll(async () => (await acciones()).includes("usuarios.invitar")).toBe(true);
    expect(await acciones()).toEqual(expect.arrayContaining(deSalon));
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
