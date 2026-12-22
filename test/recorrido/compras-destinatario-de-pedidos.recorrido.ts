import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { abrirAreaDelMenu } from "./apoyo/menu";

/**
 * «ELEGIR A QUIÉN SE PIDEN LOS PAGOS» de punta a punta en la app REAL con un navegador real y un Postgres real: se llega desde el menú de Compras; sin configurar el campo está vacío y «Guardar» apagado; un DOBLE
 * CLIC real en «Guardar» deja UNA versión y UNA auditoría; la dirección queda al recargar; cambiarla agrega la versión siguiente sin borrar la anterior; y ningún componente rompe en el navegador.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de «Elegir a quién se piden los pagos»", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;

  const ir = async (ruta: string) => {
    await pagina.goto(`${mundo.url}${ruta}`);
    await pagina.waitForLoadState("networkidle");
  };
  const contar = async (consulta: string) =>
    Number((await mundo.mundo.dueno.query<{ n: string }>(consulta, [mundo.empresa])).rows[0]?.n);
  const versiones = () =>
    contar("select count(*)::text as n from destinatario_de_pedidos where empresa_id = $1");
  const auditorias = () =>
    contar(
      "select count(*)::text as n from auditoria_empresa where empresa_id = $1 and accion = 'DESTINATARIO_DE_PEDIDOS_CONFIGURADO'",
    );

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

  it("se llega desde el menú de Compras; sin configurar el campo está vacío y «Guardar» apagado", async () => {
    await ir("/compras");
    await abrirAreaDelMenu(pagina, "Compras");
    const entrada = pagina
      .getByRole("navigation", { name: "Navegación principal" })
      .getByRole("link", { name: "Elegir a quién se piden los pagos", exact: true });
    await entrada.waitFor();
    await entrada.click();
    await pagina.waitForURL("**/compras/pedidos-de-pago/destinatario");
    expect(await pagina.getByLabel("Email").inputValue()).toBe("");
    expect(await pagina.getByRole("button", { name: "Guardar" }).isDisabled()).toBe(true);
    expect(await versiones()).toBe(0);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
  });

  it("un doble clic en «Guardar» deja UNA versión y UNA auditoría; recargar la muestra y cambiarla agrega la siguiente", async () => {
    await ir("/compras/pedidos-de-pago/destinatario");
    await pagina.getByLabel("Email").fill("pagos@hotel.test");
    await pagina.getByRole("button", { name: "Guardar" }).dblclick();
    await expect.poll(auditorias).toBe(1);
    expect(await versiones()).toBe(1);
    // La redirección de la acción puede seguir en curso: se espera antes de navegar.
    await pagina.waitForLoadState("networkidle");
    await ir("/compras/pedidos-de-pago/destinatario");
    expect(await pagina.getByLabel("Email").inputValue()).toBe("pagos@hotel.test");
    await pagina.getByLabel("Email").fill("tesoreria@hotel.test");
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await expect.poll(versiones).toBe(2);
    await expect.poll(auditorias).toBe(2);
    await pagina.waitForLoadState("networkidle");
    await ir("/compras/pedidos-de-pago/destinatario");
    expect(await pagina.getByLabel("Email").inputValue()).toBe("tesoreria@hotel.test");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });
});
