import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { abrirAreaDelMenu } from "./apoyo/menu";

/**
 * «NUEVA FAMILIA» y «RENOMBRAR» de punta a punta en la app REAL construida y con un navegador real, entrando POR EL MENÚ como lo hace la persona: Catálogo → Familias → «Nueva familia» → el nombre →
 * «Guardar» (con un doble toque: UNA sola familia y UNA sola auditoría) → la familia queda en la lista. Un nombre repetido (aunque cambie la mayúscula) no crea otra y el aviso sale pegado al campo con
 * lo escrito conservado. Después, la ficha → «Nombre» → «Guardar» con doble toque (una sola edición, versión 2, una sola auditoría); y desde DOS pestañas con la misma versión: gana la primera y la
 * segunda recibe el genérico sin pisar nada. Lo que esta prueba ve y las de componentes y las de integración no: la página en el servidor (permisos, lectura de la base), la clave de creación y la
 * versión ligadas a la acción con `.bind` y que ningún componente rompa en el navegador (React #441).
 *
 * El módulo `catalogo` está «en desarrollo» en la app real: SOLO en el proceso de esta prueba se lee como «disponible» (`apoyo/activar-modulos-en-desarrollo.mjs`); la empresa lo tiene activo por su
 * plan, como pide el guard.
 */
const base = inject("baseDePruebas");
const CELULAR = { width: 390, height: 844 } as const;

describe.skipIf(base === null)("recorrido de Familias: Nueva familia y Renombrar", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;

  const familias = async () =>
    (
      await mundo.mundo.dueno.query<{ id: string; nombre: string; version: number }>(
        "select id, nombre, version from familia_de_producto where empresa_id = $1 order by nombre",
        [mundo.empresa],
      )
    ).rows;
  const auditorias = async (accion: string) =>
    Number(
      (
        await mundo.mundo.dueno.query<{ n: string }>(
          "select count(*)::text as n from auditoria_empresa where empresa_id = $1 and accion = $2",
          [mundo.empresa, accion],
        )
      ).rows[0]?.n,
    );
  const menu = () => pagina.getByRole("navigation", { name: "Navegación principal" });
  const iraLaListaPorElMenu = async () => {
    await abrirAreaDelMenu(pagina, "Catálogo");
    await menu().locator('a[href="/catalogo/familias"]').dispatchEvent("click");
    await pagina.waitForURL(/\/catalogo\/familias$/);
    await pagina.waitForLoadState("networkidle");
  };
  const guardar = (p: Page) => p.getByRole("button", { name: "Guardar", exact: true });
  const nombre = (p: Page) => p.getByLabel("Nombre", { exact: true });

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "vidriera"],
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

  it("por el menú: Catálogo → Familias ofrece «Nueva familia»; el formulario abre vacío y «Guardar» apagado", async () => {
    await pagina.goto(`${mundo.url}/cuenta`);
    await pagina.waitForLoadState("networkidle");
    await iraLaListaPorElMenu();
    await pagina.getByRole("heading", { name: "Familias" }).waitFor();
    await pagina.getByRole("link", { name: "Nueva familia" }).click();
    await pagina.waitForURL(/\/catalogo\/familias\/nueva$/);
    await pagina.getByRole("heading", { name: "Nueva familia" }).waitFor();
    expect(await nombre(pagina).inputValue()).toBe("");
    expect(await guardar(pagina).isDisabled()).toBe(true);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("«Guardar» con DOBLE TOQUE: queda UNA familia en la lista y UNA auditoría", async () => {
    await nombre(pagina).fill("Gaseosas");
    await guardar(pagina).dblclick();
    await pagina.waitForURL(/\/catalogo\/familias$/);
    await pagina.getByRole("link", { name: "Gaseosas" }).waitFor();
    expect((await familias()).map((f) => [f.nombre, f.version])).toEqual([["Gaseosas", 1]]);
    expect(await auditorias("FAMILIA_CREADA")).toBe(1);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("un nombre repetido (con otra mayúscula) no crea otra: el aviso sale pegado al campo y lo escrito se conserva", async () => {
    await pagina.getByRole("link", { name: "Nueva familia" }).click();
    await pagina.waitForURL(/\/catalogo\/familias\/nueva$/);
    await nombre(pagina).fill("GASEOSAS");
    await guardar(pagina).click();
    await pagina.getByText("Ya existe una familia con ese nombre").waitFor();
    expect(await nombre(pagina).getAttribute("aria-invalid")).toBe("true");
    expect(await nombre(pagina).inputValue()).toBe("GASEOSAS");
    expect((await familias()).map((f) => f.nombre)).toEqual(["Gaseosas"]);
    expect(await auditorias("FAMILIA_CREADA")).toBe(1);
    // Con otro nombre sí se crea (el mismo formulario, ahora con una clave que ya usó el intento fallido: no queda nada a medias).
    await nombre(pagina).fill("Aguas");
    await guardar(pagina).click();
    await pagina.waitForURL(/\/catalogo\/familias$/);
    await pagina.getByRole("link", { name: "Aguas" }).waitFor();
    expect((await familias()).map((f) => f.nombre)).toEqual(["Aguas", "Gaseosas"]);
    expect(await auditorias("FAMILIA_CREADA")).toBe(2);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("ficha → «Nombre» → «Guardar» con doble toque: una sola edición, versión 2 y el título nuevo en la ficha", async () => {
    await pagina.getByRole("link", { name: "Gaseosas" }).click();
    await pagina.getByRole("heading", { name: "Gaseosas" }).waitFor();
    await pagina.getByRole("link", { name: "Nombre", exact: true }).click();
    await pagina.waitForURL(/\/nombre$/);
    expect(await nombre(pagina).inputValue()).toBe("Gaseosas");
    await nombre(pagina).fill("Gaseosas y jugos");
    await guardar(pagina).dblclick();
    await pagina.getByRole("heading", { name: "Gaseosas y jugos" }).waitFor();
    const filas = await familias();
    expect(filas.find((f) => f.nombre === "Gaseosas y jugos")?.version).toBe(2);
    expect(await auditorias("FAMILIA_EDITADA")).toBe(1);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("dos pestañas con la misma versión: gana la primera y la segunda recibe el genérico sin pisar nada", async () => {
    const id = (await familias()).find((f) => f.nombre === "Gaseosas y jugos")?.id ?? "";
    const otra = await contexto.newPage();
    await pagina.goto(`${mundo.url}/catalogo/familias/${id}/nombre`);
    await otra.goto(`${mundo.url}/catalogo/familias/${id}/nombre`);
    await nombre(pagina).fill("Bebidas con gas");
    await nombre(otra).fill("Bebidas sin gas");
    await guardar(pagina).click();
    await pagina.getByRole("heading", { name: "Bebidas con gas" }).waitFor();
    await guardar(otra).click();
    await otra.getByText("Esta acción no está permitida").waitFor();
    expect((await familias()).map((f) => f.nombre)).toEqual(["Aguas", "Bebidas con gas"]);
    expect(await auditorias("FAMILIA_EDITADA")).toBe(2);
    await otra.close();
  });

  it("renombrar a un nombre que ya tiene otra familia avisa «Ya existe una familia con ese nombre» y no cambia nada", async () => {
    const id = (await familias()).find((f) => f.nombre === "Bebidas con gas")?.id ?? "";
    await pagina.goto(`${mundo.url}/catalogo/familias/${id}/nombre`);
    await nombre(pagina).fill("aguas");
    await guardar(pagina).click();
    await pagina.getByText("Ya existe una familia con ese nombre").waitFor();
    expect((await familias()).map((f) => f.nombre)).toEqual(["Aguas", "Bebidas con gas"]);
    expect(await auditorias("FAMILIA_EDITADA")).toBe(2);
    expect(vigilante.tomar()).toEqual([]);
  });
});
