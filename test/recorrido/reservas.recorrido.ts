import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * PR-RES-1: «Habitaciones» y «Tipos de habitación» de punta a punta, con la app REAL construida, un navegador real y una base real. El módulo `reservas` sigue «en desarrollo» en el catálogo:
 * acá se lee como disponible SOLO en el proceso de esta app (`activarModulosEnDesarrollo`). El gerente entra a «Habitaciones» sin ningún tipo y la pantalla lo manda a «Tipos de habitación»;
 * agrega «Doble» con un DOBLE toque en «Guardar» (queda UN tipo), vuelve, agrega la habitación «101» (queda con el tipo y las horas de siempre) y la da de baja desde mañana. Lo que esta prueba
 * ve y las de componentes no: la página en el servidor (permisos, módulo, sucursal), las acciones de servidor, la revalidación y las cabeceras de la app. Lo escrito lo comprueba contra la base.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de tipos de habitación y habitaciones", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;

  const contar = async (sql: string, parametros: unknown[]) =>
    Number((await mundo.mundo.dueno.query<{ n: string }>(sql, parametros)).rows[0]?.n);
  const tipos = (nombre: string) =>
    contar(
      "select count(*)::text as n from categoria_de_recurso where empresa_id = $1 and nombre = $2",
      [mundo.empresa, nombre],
    );
  const habitaciones = (nombre: string) =>
    contar("select count(*)::text as n from recurso where empresa_id = $1 and nombre = $2", [
      mundo.empresa,
      nombre,
    ]);

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulos: ["facturacion", "reservas"],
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

  it("sin tipos, «Habitaciones» lleva a «Tipos de habitación» en lugar de ofrecer agregar", async () => {
    const r = await pagina.goto(`${mundo.url}/reservas/habitaciones`);
    await pagina.waitForLoadState("networkidle");
    expect(r?.status()).toBe(200);
    const principal = pagina.getByRole("main");
    expect(await principal.getByRole("button", { name: "Agregar habitación" }).count()).toBe(0);
    // «Tipos de habitación» figura dos veces: como pestaña (en la navegación de Reservas) y como el enlace que reemplaza a «Agregar habitación». Se distinguen por región y por el aspecto de acción.
    const pestanas = principal.getByRole("navigation", { name: "Reservas" });
    expect(await pestanas.getByRole("link", { name: "Tipos de habitación" }).count()).toBe(1);
    await principal
      .locator("a[data-variante='primaria']", { hasText: "Tipos de habitación" })
      .click();
    await pagina.waitForURL("**/reservas/tipos-de-habitacion");
    expect(pagina.url()).toBe(`${mundo.url}/reservas/tipos-de-habitacion`);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("agrega un tipo con DOBLE toque en «Guardar»: queda UNO y aparece en la lista", async () => {
    await pagina.getByRole("button", { name: "Agregar tipo de habitación" }).click();
    const ventana = pagina.getByRole("dialog");
    await ventana.getByLabel("Nombre", { exact: true }).fill("Doble");
    await ventana.getByLabel("Hospedaje", { exact: true }).check();
    await ventana.getByLabel("Adultos como máximo").fill("2");
    await ventana.getByLabel("Menores como máximo").fill("1");
    await ventana.getByLabel("Plazas", { exact: true }).fill("2");
    await ventana.getByLabel("Plazas en cama compartida").fill("2");
    await ventana.getByLabel("Camas extra como máximo").fill("1");
    await ventana.getByLabel("Cunas como máximo").fill("1");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    const respuesta = pagina.waitForResponse((r) => r.request().method() === "POST");
    await ventana.getByRole("button", { name: "Guardar" }).dblclick();
    await respuesta;
    await pagina.getByText("Hospedaje · 2 adultos · 1 menor · 2 plazas · 0 habitaciones").waitFor();
    expect(await tipos("Doble")).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("agrega la habitación «101» con el tipo y las horas de siempre, y la da de baja desde mañana", async () => {
    await pagina.goto(`${mundo.url}/reservas/habitaciones`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: "Agregar habitación" }).click();
    const alta = pagina.getByRole("dialog");
    await alta.getByLabel("Nombre", { exact: true }).fill("101");
    await alta.getByRole("button", { name: "Guardar" }).click();
    await pagina.getByText("Doble · entrada 14:00 · salida 10:00").waitFor();
    expect(await habitaciones("101")).toBe(1);

    await pagina.getByRole("button", { name: "Dar de baja" }).click();
    const baja = pagina.getByRole("dialog");
    const desde = baja.getByLabel("Desde el día");
    await desde.fill((await desde.getAttribute("min")) ?? "");
    await baja.getByRole("button", { name: "Dar de baja" }).click();
    await pagina.getByText(/^Se da de baja el \d{2}\/\d{2}\/\d{4}$/).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });
});
