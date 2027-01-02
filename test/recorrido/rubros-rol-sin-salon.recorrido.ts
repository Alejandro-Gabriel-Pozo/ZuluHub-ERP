import { desbordeHorizontal } from "./apoyo/ancho";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * La ficha de un rol en un negocio que apagó «salon»: si el rol no tiene nada de salón, no se dibuja; si
 * tiene, se ve para poder sacarlo (nada oculto queda concedido). Se corre en un teléfono.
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

  const prenderSalon = (activo: boolean) =>
    mundo.mundo.dueno.query(
      "update modulo_de_empresa set activo = $2 where empresa_id = $1 and modulo = 'salon'",
      [mundo.empresa, activo],
    );
  const guardar = () => pagina.getByRole("button", { name: "Guardar" });

  it("sin nada de salón no se ve; con un permiso de salón se ve, se saca y recién ahí desaparece", async () => {
    await ir("/cuenta/roles/nuevo");
    await pagina.getByLabel("Nombre").fill("Encargado");
    await guardar().click();
    await pagina.waitForURL(/\/cuenta\/roles\/[0-9a-f-]{36}$/);
    await pagina.waitForLoadState("networkidle");
    const ruta = new URL(pagina.url()).pathname;

    await prenderSalon(false);
    await ir(ruta);
    expect(await casillas().count()).toBe(0);

    await prenderSalon(true);
    await ir(ruta);
    const deBase = (await acciones()).length;
    const primera = casillas().and(pagina.locator(":not([disabled])")).first();
    await primera.check();
    await guardar().click();
    // Espera a que el permiso de salón quede guardado (los que todo rol tiene ya estaban).
    await expect.poll(async () => (await acciones()).length).toBeGreaterThan(deBase);
    const conSalon = await acciones();

    await prenderSalon(false);
    await ir(ruta);
    expect(await primera.isChecked()).toBe(true);
    await primera.uncheck();
    await guardar().dblclick();
    await expect.poll(async () => (await acciones()).length).toBe(conSalon.length - 1);
    await ir(ruta);
    expect(await casillas().count()).toBe(0);

    for (const [ancho, letra] of [
      [390, "16px"],
      [360, "16px"],
      [360, "28px"],
      [360, "34px"],
      [390, "34px"],
    ] as const) {
      await pagina.setViewportSize({ width: ancho, height: 800 });
      await pagina.evaluate(`document.documentElement.style.fontSize = "${letra}"`);
      expect(await desbordeHorizontal(pagina)).toBeLessThanOrEqual(0);
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    }
    expect(vigilante.tomar()).toEqual([]);
  });
});
