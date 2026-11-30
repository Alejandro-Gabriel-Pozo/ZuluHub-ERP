import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «FAMILIAS» de punta a punta en la app REAL construida y con un navegador real, entrando POR EL MENÚ como lo hace la persona: Catálogo → Familias → la fila de la familia → «Desactivar» (con un
 * doble toque) → queda «Desactivado» con «Reactivar» → «Reactivar» → vuelve a estar activa. Nada se borra (la fila y sus productos quedan) y cada cambio deja UNA entrada de auditoría. Lo que esta
 * prueba ve y las de componentes y las de integración no: la página en el servidor (permisos, lectura de la base), la acción de servidor ligada con `.bind` (familia, versión y estado), la lista que
 * se vuelve a leer con la versión nueva y que ningún componente rompa en el navegador (React #441).
 *
 * El módulo `catalogo` está «en desarrollo» en la app real: SOLO en el proceso de esta prueba se lee como «disponible» (`apoyo/activar-modulos-en-desarrollo.mjs`); la empresa lo tiene activo por su
 * plan, como pide el guard.
 */
const base = inject("baseDePruebas");
const CELULAR = { width: 390, height: 844 } as const;
const FAMILIA = "0d0d0d0d-1111-4222-8333-444444444441";

describe.skipIf(base === null)("recorrido de Familias: Desactivar y Reactivar", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;

  const activa = async () =>
    (
      await mundo.mundo.dueno.query<{ activa: boolean }>(
        "select activa from familia_de_producto where empresa_id = $1 and id = $2",
        [mundo.empresa, FAMILIA],
      )
    ).rows[0]?.activa;
  const auditorias = async () =>
    Number(
      (
        await mundo.mundo.dueno.query<{ n: string }>(
          "select count(*)::text as n from auditoria_empresa where empresa_id = $1 and entidad_id = $2 and accion = 'FAMILIA_EDITADA'",
          [mundo.empresa, FAMILIA],
        )
      ).rows[0]?.n,
    );
  const menu = () => pagina.getByRole("navigation", { name: "Navegación principal" });
  const boton = (nombre: string) => pagina.getByRole("button", { name: nombre, exact: true });
  const fila = () => pagina.locator("li").filter({ hasText: "Cafés" });
  /** Catálogo → Familias desde el menú, como lo hace la persona (la entrada cuelga de un desplegable: el clic va directo al enlace). */
  const iraLaListaPorElMenu = async () => {
    await menu().getByText("Catálogo", { exact: true }).first().click();
    await menu().locator('a[href="/catalogo/familias"]').dispatchEvent("click");
    await pagina.waitForURL(/\/catalogo\/familias$/);
    await pagina.waitForLoadState("networkidle");
  };

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "vidriera"],
      activarModulosEnDesarrollo: true,
    });
    await mundo.mundo.dueno.query(
      "insert into familia_de_producto (id, empresa_id, nombre, nombre_clave) values ($1, $2, 'Cafés', 'cafés')",
      [FAMILIA, mundo.empresa],
    );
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

  it("por el menú: Catálogo → Familias muestra la familia con su cantidad de productos y «Desactivar»; ningún componente rompe", async () => {
    await pagina.goto(`${mundo.url}/cuenta`);
    await pagina.waitForLoadState("networkidle");
    await iraLaListaPorElMenu();
    await pagina.getByRole("heading", { name: "Familias" }).waitFor();
    await fila().getByText("0 productos").waitFor();
    await fila().getByRole("button", { name: "Desactivar", exact: true }).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("«Desactivar» con DOBLE TOQUE: queda desactivada (marca y «Reactivar»), una sola entrada de auditoría y la fila sigue ahí", async () => {
    await fila().getByRole("button", { name: "Desactivar", exact: true }).dblclick();
    await fila().getByText("Desactivado", { exact: true }).waitFor();
    await fila().getByRole("button", { name: "Reactivar", exact: true }).waitFor();
    expect(await activa()).toBe(false);
    expect(await auditorias()).toBe(1);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("recargar la lista por el menú la muestra desactivada; «Reactivar» la devuelve: activa otra vez, sin marca, y una entrada de auditoría por cada cambio", async () => {
    await iraLaListaPorElMenu();
    await fila().getByText("Desactivado", { exact: true }).waitFor();
    await fila().getByRole("button", { name: "Reactivar", exact: true }).dblclick();
    await fila().getByRole("button", { name: "Desactivar", exact: true }).waitFor();
    expect(await fila().getByText("Desactivado", { exact: true }).count()).toBe(0);
    expect(await activa()).toBe(true);
    expect(await auditorias()).toBe(2);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("la entrada «Familias» figura en el menú de Catálogo", async () => {
    await pagina.goto(`${mundo.url}/cuenta`);
    await pagina.waitForLoadState("networkidle");
    await menu().locator('a[href="/catalogo/familias"]').waitFor({ state: "attached" });
  });
});
