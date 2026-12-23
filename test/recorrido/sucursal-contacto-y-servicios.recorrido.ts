import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { abrirAreaDelMenu } from "./apoyo/menu";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { abrirElServicioDelSalon } from "./apoyo/servicio-abierto";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «CONTACTO DE LA SUCURSAL» y «SERVICIOS» de punta a punta en la app REAL con un navegador real: el gerente entra por el menú de Cuenta, carga el teléfono y guarda con doble clic (queda UN solo
 * registro de auditoría); y con el servicio del salón abierto por su camino real, entra por el menú de Ventas y lo ve «Abierto» en la lista. Los módulos «en desarrollo» se leen como «disponibles»
 * SOLO en el proceso de esta prueba.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de contacto de la sucursal y de servicios", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;

  const ir = async (ruta: string) => {
    const respuesta = await pagina.goto(`${mundo.url}${ruta}`);
    await pagina.waitForLoadState("networkidle");
    return respuesta;
  };
  const consulta = async <T extends Record<string, unknown>>(texto: string, p: unknown[] = []) =>
    (await mundo.mundo.dueno.query<T>(texto, p)).rows;

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulos: ["facturacion", "catalogo", "caja", "ventas", "comandas", "salon"],
      perillas: { salon: { tipo: "INTERRUPTOR", encendida: true } },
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

  it("contacto: del menú de Cuenta a la sucursal, cargar el teléfono y guardar con doble clic", async () => {
    await ir("/cuenta");
    await pagina.getByRole("link", { name: "Contacto de la sucursal" }).first().click();
    await pagina.waitForURL(`${mundo.url}/cuenta/contacto-de-la-sucursal`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByLabel("Teléfono").fill("2942 15-555555");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await pagina.getByRole("button", { name: "Guardar" }).dblclick();
    await pagina.waitForURL(`${mundo.url}/cuenta`, { timeout: 30_000 });

    expect(
      await consulta<{ telefono: string }>(
        "select telefono from sucursal where empresa_id = $1 and telefono is not null",
        [mundo.empresa],
      ),
    ).toEqual([{ telefono: "2942 15-555555" }]);
    expect(
      Number(
        (
          await consulta<{ n: string }>(
            "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = 'SUCURSAL_EDITADA'",
            [mundo.empresa],
          )
        )[0]?.n,
      ),
    ).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("servicios: con el servicio abierto, del menú de Ventas a la lista, donde figura «Abierto»", async () => {
    await abrirElServicioDelSalon(pagina, mundo.url);
    await ir("/cuenta");
    await abrirAreaDelMenu(pagina, "Ventas");
    await pagina
      .getByRole("navigation", { name: "Navegación principal" })
      .locator('a[href="/ventas/servicios"]')
      .dispatchEvent("click");
    await pagina.waitForURL(`${mundo.url}/ventas/servicios`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByText("Abierto", { exact: true }).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });
});
