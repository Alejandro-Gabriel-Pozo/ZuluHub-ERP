import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «RUBROS DE GASTO» (Compras GS-1) de punta a punta en la app REAL con un navegador real y un Postgres real, con la persona como GERENTE: se llega desde el menú de Compras; crear «Electricidad» y tocar
 * «Guardar» dos veces seguidas deja UN solo rubro y UNA auditoría; dos pestañas abiertas a la vez que crean el mismo nombre dejan UN rubro y la segunda ve «Ya existe un rubro con ese nombre»; «Desactivar» lo deja a la
 * vista con «Desactivado» y sin botón; la empresa nace sin rubros. Lo que no ven las pruebas de componentes: las acciones de servidor reales, las páginas con sus acciones ligadas, el reinicio del formulario
 * tras la acción y que ningún componente rompa en el navegador.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de «Rubros de gasto»", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;

  const ir = async (ruta: string, p: Page = pagina) => {
    await p.goto(`${mundo.url}${ruta}`);
    await p.waitForLoadState("networkidle");
  };
  const sinViolacionesDeAxe = async () => expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
  const contar = async (consulta: string, parametros: unknown[]) =>
    Number((await mundo.mundo.dueno.query<{ n: string }>(consulta, parametros)).rows[0]?.n);
  // La lista de rubros (el menú también son elementos de lista: se acota por su nombre).
  const lista = () => pagina.getByRole("list", { name: "Rubros de gasto" });
  const rubros = () =>
    contar("select count(*)::text as n from rubro_de_gasto where empresa_id = $1", [mundo.empresa]);
  const auditorias = (accion: string) =>
    contar(
      "select count(*)::text as n from auditoria_empresa where empresa_id = $1 and accion = $2",
      [mundo.empresa, accion],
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

  it("se llega desde el menú de Compras; la empresa nace sin rubros y «Guardar» está apagado con el campo vacío", async () => {
    await ir("/compras");
    await pagina
      .getByRole("navigation", { name: "Navegación principal" })
      .getByText("Compras", { exact: true })
      .first()
      .click();
    const entrada = pagina
      .getByRole("navigation", { name: "Navegación principal" })
      .getByRole("link", { name: "Rubros de gasto", exact: true });
    await entrada.waitFor();
    expect(await entrada.getAttribute("href")).toBe("/compras/rubros-de-gasto");
    await entrada.click();
    await pagina.waitForURL("**/compras/rubros-de-gasto");
    await pagina.getByLabel("Nuevo rubro").waitFor();
    expect(await pagina.getByRole("heading", { level: 1 }).allTextContents()).toEqual([
      "Rubros de gasto",
    ]);
    expect(await rubros()).toBe(0);
    expect(await lista().getByRole("listitem").count()).toBe(0);
    expect(await pagina.getByRole("button", { name: "Guardar" }).isDisabled()).toBe(true);
    await sinViolacionesDeAxe();
  });

  it("crear «Electricidad» y tocar «Guardar» dos veces seguidas deja UN solo rubro y UNA auditoría; recargar lo muestra", async () => {
    await ir("/compras/rubros-de-gasto");
    await pagina.getByLabel("Nuevo rubro").fill("Electricidad");
    await pagina.getByRole("button", { name: "Guardar" }).dblclick();
    await expect.poll(() => auditorias("RUBRO_DE_GASTO_CREADO")).toBe(1);
    await pagina.getByText("Electricidad", { exact: true }).waitFor();
    expect(await rubros()).toBe(1);
    expect(await auditorias("RUBRO_DE_GASTO_CREADO")).toBe(1);
    expect(await pagina.getByLabel("Nuevo rubro").inputValue()).toBe("");
    await ir("/compras/rubros-de-gasto");
    expect(await lista().getByRole("listitem").allTextContents()).toEqual([
      expect.stringContaining("Electricidad"),
    ]);
    await sinViolacionesDeAxe();
  });

  it("dos pestañas abiertas a la vez que crean el mismo nombre: la primera lo crea y la segunda ve «Ya existe un rubro con ese nombre»; queda UN rubro", async () => {
    const otraPestana = await contexto.newPage();
    try {
      await ir("/compras/rubros-de-gasto");
      await ir("/compras/rubros-de-gasto", otraPestana);
      await pagina.getByLabel("Nuevo rubro").fill("Alquiler");
      await otraPestana.getByLabel("Nuevo rubro").fill("alquiler");
      await pagina.getByRole("button", { name: "Guardar" }).click();
      await expect.poll(() => rubros()).toBe(2);
      await otraPestana.getByRole("button", { name: "Guardar" }).click();
      await otraPestana.getByText("Ya existe un rubro con ese nombre").waitFor();
      expect(await rubros()).toBe(2);
      expect(await auditorias("RUBRO_DE_GASTO_CREADO")).toBe(2);
      expect(
        await contar(
          "select count(*)::text as n from rubro_de_gasto where empresa_id = $1 and nombre_clave = 'alquiler'",
          [mundo.empresa],
        ),
      ).toBe(1);
    } finally {
      await otraPestana.close();
    }
  });

  it("«Desactivar» deja el rubro a la vista con «Desactivado» y sin botón; dos toques seguidos = UNA desactivación y UNA auditoría", async () => {
    await ir("/compras/rubros-de-gasto");
    const fila = lista().getByRole("listitem").filter({ hasText: "Electricidad" });
    await fila.getByRole("button", { name: "Desactivar" }).dblclick();
    await expect.poll(() => auditorias("RUBRO_DE_GASTO_DESACTIVADO")).toBe(1);
    await fila.getByText("Desactivado").waitFor();
    expect(await fila.getByRole("button").count()).toBe(0);
    expect(await auditorias("RUBRO_DE_GASTO_DESACTIVADO")).toBe(1);
    // Queda a la vista tras recargar, al final de la lista, y su nombre sigue ocupado.
    await ir("/compras/rubros-de-gasto");
    expect(await lista().getByRole("listitem").allTextContents()).toEqual([
      expect.stringContaining("Alquiler"),
      expect.stringContaining("Electricidad"),
    ]);
    await sinViolacionesDeAxe();
    expect(vigilante.tomar()).toEqual([]);
  });
});
