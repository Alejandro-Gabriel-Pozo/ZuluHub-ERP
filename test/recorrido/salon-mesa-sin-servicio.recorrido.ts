import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * Hallazgo H5 del informe de Usuario 0: una mesa sin servicio abierto no dejaba salida (solo «No hay un servicio abierto» al tomar el pedido; «Abrir servicio» estaba en el salón y en la venta rápida, no en la
 * mesa). De punta a punta en la app REAL: la ficha de una mesa libre, sin servicio abierto, ofrece «Abrir servicio» (el mismo botón y el mismo permiso de la franja del salón); un doble toque deja UN solo servicio
 * abierto; con el servicio abierto el botón desaparece de la mesa y «Tomar pedido» funciona.
 */
const base = inject("baseDePruebas");
const CELULAR = { width: 390, height: 844 } as const;

describe.skipIf(base === null)("recorrido: abrir el servicio desde la mesa", () => {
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
  const contar = async (consulta: string, parametros: unknown[] = []) =>
    Number((await mundo.mundo.dueno.query<{ n: string }>(consulta, parametros)).rows[0]?.n);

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
    contexto = await navegador.newContext({ ignoreHTTPSErrors: true, viewport: CELULAR });
    await contexto.addCookies([...mundo.cookies]);
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
  });
  afterAll(async () => {
    await navegador?.close();
    await mundo?.cerrar();
  });

  it("en la mesa sin servicio abierto sale «Abrir servicio»; un doble toque abre uno solo y después se puede tomar el pedido", async () => {
    await ir("/salon/mesas/nueva");
    await pagina.getByLabel("Número", { exact: true }).fill("5");
    await pagina.getByLabel("Columna", { exact: true }).fill("1");
    await pagina.getByLabel("Fila", { exact: true }).fill("1");
    await pagina.getByLabel("Sillas", { exact: true }).fill("4");
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await pagina.waitForURL("**/salon/mesas");

    // Sin servicio abierto: se llega a la mesa desde el mapa y la mesa ofrece abrirlo.
    await ir("/salon");
    await pagina.getByRole("link", { name: "Mesa 5" }).click();
    await pagina.waitForURL(/\/salon\/cuenta\/[0-9a-f-]{36}$/);
    await pagina.getByText("Mesa libre").waitFor();
    const abrir = pagina.getByRole("button", { name: "Abrir servicio" });
    await abrir.waitFor();
    expect(await pagina.getByRole("button", { name: "Cerrar servicio" }).count()).toBe(0);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

    // Lo ya escrito en «Comensales» antes de abrir el servicio no se pierde con la recarga que sigue.
    await pagina.getByLabel("Comensales", { exact: true }).fill("3");

    // Doble toque: un solo servicio abierto, y el botón desaparece de la mesa.
    await abrir.dblclick();
    await abrir.waitFor({ state: "detached" });
    expect(
      await contar(
        "select count(*)::text as n from servicio_de_sucursal where empresa_id = $1 and estado = 'ABIERTO'",
        [mundo.empresa],
      ),
    ).toBe(1);
    expect(await pagina.getByRole("button", { name: "Cerrar servicio" }).count()).toBe(0);

    // Con el servicio abierto, tomar el pedido funciona (antes: «No hay un servicio abierto»).
    expect(await pagina.getByLabel("Comensales", { exact: true }).inputValue()).toBe("3");
    await pagina.getByRole("button", { name: "Tomar pedido" }).click();
    await pagina.getByText("La mesa no tiene pedido").waitFor();
    expect(
      await contar("select count(*)::text as n from cuenta_consumo where empresa_id = $1", [
        mundo.empresa,
      ]),
    ).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });
});
