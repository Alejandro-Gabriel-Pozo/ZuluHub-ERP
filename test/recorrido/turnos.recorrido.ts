import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { abrirAreaDelMenu } from "./apoyo/menu";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { esperarLaAccion, otraPestana } from "./apoyo/accion";
import { auditarPantallaChica } from "./apoyo/pantalla-chica";

/**
 * Turnos de punta a punta, con la app REAL construida, un navegador y una base real: desde el menú, cargar un profesional con DOBLE toque en «Guardar» (queda UNO), cambiarlo, y que una pestaña vieja
 * no pise el cambio. El módulo sigue «en desarrollo» en el catálogo: acá se lee como disponible SOLO en el proceso de esta app (`activarModulosEnDesarrollo`). Lo escrito se comprueba contra la base.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de turnos", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;

  const profesionales = async () =>
    (
      await mundo.mundo.dueno.query<{ nombre: string; baja: string | null }>(
        `select r.nombre, r.inactivo_desde::text as baja from recurso_de_agenda a
           join recurso r on r.id = a.recurso_id where a.empresa_id = $1 order by r.nombre`,
        [mundo.empresa],
      )
    ).rows;

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulos: ["turnos"],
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

  it("desde el menú carga un profesional con DOBLE toque en «Guardar»: queda UNO", async () => {
    await pagina.goto(`${mundo.url}/`);
    await pagina.waitForLoadState("networkidle");
    const menu = await abrirAreaDelMenu(pagina, "Ventas");
    await menu.getByRole("link", { name: "Profesionales" }).click();
    await pagina.waitForURL("**/turnos/profesionales");
    await pagina.waitForLoadState("networkidle");
    await pagina.getByText("Todavía no hay profesionales cargados.").waitFor();
    await pagina.getByRole("button", { name: "Agregar profesional" }).click();
    const ventana = pagina.getByRole("dialog");
    await ventana.getByLabel("Nombre", { exact: true }).fill("Sol");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await ventana.getByRole("button", { name: "Guardar" }).dblclick();
    await ventana.waitFor({ state: "hidden" });
    await pagina.getByText("Sol", { exact: true }).waitFor();
    expect(await profesionales()).toEqual([{ nombre: "Sol", baja: null }]);
    expect(await auditarPantallaChica(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("lo cambia; una pestaña vieja no pisa el cambio y lo dice", async () => {
    const otraVista = await otraPestana(contexto, vigilante, HOST_DEL_RECORRIDO);
    const vieja = otraVista.pagina;
    await vieja.goto(pagina.url());
    await vieja.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: "Editar" }).click();
    const ventana = pagina.getByRole("dialog");
    await ventana.getByLabel("Nombre", { exact: true }).fill("Sol Pérez");
    await esperarLaAccion(pagina, () => ventana.getByRole("button", { name: "Guardar" }).click());
    await ventana.waitFor({ state: "hidden" });
    await vieja.getByRole("button", { name: "Editar" }).click();
    const otra = vieja.getByRole("dialog");
    await otra.getByLabel("Nombre", { exact: true }).fill("Otro nombre");
    await otra.getByRole("button", { name: "Guardar" }).click();
    await otra.getByText("Alguien cambió este profesional. Volvé a abrirlo.").waitFor();
    expect(await profesionales()).toEqual([{ nombre: "Sol Pérez", baja: null }]);
    await vieja.close();
    expect(vigilante.tomar()).toEqual([]);
  });
});
