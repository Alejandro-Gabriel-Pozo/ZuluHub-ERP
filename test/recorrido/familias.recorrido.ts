import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { productoDeBase } from "../integracion/catalogo-apoyo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { abrirAreaDelMenu, abrirElMenuLateral } from "./apoyo/menu";

/**
 * «FAMILIAS» de punta a punta en la app REAL construida y con un navegador real, entrando POR EL MENÚ como lo hace la persona: Catálogo → Familias → la fila de la familia → «Desactivar» (con un
 * doble toque) → queda «Desactivado» con «Reactivar» → «Reactivar» → vuelve a estar activa. Nada se borra (la fila y sus productos quedan) y cada cambio deja UNA entrada de auditoría. Lo que esta
 * prueba ve y las de componentes y las de integración no: la página en el servidor (permisos, lectura de la base), la acción de servidor ligada con `.bind` (familia, versión y estado), la lista que
 * se vuelve a leer con la versión nueva y que ningún componente rompa en el navegador (React #441).
 *
 * Después, la FICHA de la familia (también entrando por el menú): fija «Agrupar en la carta» y «Guardar» con doble toque (un solo cambio, una sola auditoría), «Agregar producto» (busca, elige y vuelve a la
 * ficha con el producto adentro) y «Quitar» (pregunta, «No» vuelve atrás, «Sí, quitar» lo saca; el producto sigue existiendo y el vínculo queda con quién y cuándo).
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
  let producto = "";
  const miembrosVigentes = async () =>
    Number(
      (
        await mundo.mundo.dueno.query<{ n: string }>(
          "select count(*)::text as n from miembro_de_familia where empresa_id = $1 and familia_id = $2 and quitado_en is null",
          [mundo.empresa, FAMILIA],
        )
      ).rows[0]?.n,
    );
  const auditoriasDe = async (accion: string) =>
    Number(
      (
        await mundo.mundo.dueno.query<{ n: string }>(
          "select count(*)::text as n from auditoria_empresa where empresa_id = $1 and entidad_id = $2 and accion = $3",
          [mundo.empresa, FAMILIA, accion],
        )
      ).rows[0]?.n,
    );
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
  const fila = () => pagina.locator("li").filter({ hasText: "Cafés" });
  /** Catálogo → Familias desde el menú, como lo hace la persona (la entrada cuelga de un desplegable: el clic va directo al enlace). */
  const iraLaListaPorElMenu = async () => {
    await abrirAreaDelMenu(pagina, "Catálogo");
    await menu().locator('a[href="/catalogo/familias"]').dispatchEvent("click");
    await pagina.waitForURL(`${mundo.url}/catalogo/familias`);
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
    producto = await productoDeBase(mundo.mundo.dueno, mundo.empresa, { nombre: "Cortado" });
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

  it("la ficha (por el menú y el nombre de la familia): «Agrupar en la carta», «Mayor precio primero» y «Guardar» con DOBLE TOQUE dejan un solo cambio y una sola auditoría", async () => {
    await iraLaListaPorElMenu();
    await pagina.getByRole("link", { name: "Cafés" }).click();
    await pagina.waitForURL(new RegExp(`/catalogo/familias/${FAMILIA}$`));
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("heading", { name: "Cafés" }).waitFor();
    await pagina.getByLabel("Agrupar en la carta").check();
    await pagina.getByLabel("Mayor precio primero").check();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

    await pagina.getByRole("button", { name: "Guardar", exact: true }).dblclick();
    await expect
      .poll(
        async () =>
          (
            await mundo.mundo.dueno.query<{
              agrupar_en_vidriera: boolean;
              mayor_precio_primero: boolean;
            }>(
              "select agrupar_en_vidriera, mayor_precio_primero from familia_de_producto where id = $1",
              [FAMILIA],
            )
          ).rows[0],
      )
      .toEqual({ agrupar_en_vidriera: true, mayor_precio_primero: true });
    await pagina.waitForLoadState("networkidle");
    expect(await pagina.getByLabel("Agrupar en la carta").isChecked()).toBe(true);
    expect(await pagina.getByLabel("Mayor precio primero").isChecked()).toBe(true);
    expect(await auditorias()).toBe(3);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("«Agregar producto»: busca, elige el producto y vuelve a la ficha con él adentro, una sola vez", async () => {
    await pagina.getByRole("link", { name: "Agregar producto" }).click();
    await pagina.waitForURL(`${mundo.url}/catalogo/familias/${FAMILIA}/agregar`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByLabel("Buscar").fill("Cort");
    await pagina.getByRole("button", { name: "Buscar", exact: true }).click();
    await pagina.waitForLoadState("networkidle");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

    await pagina.getByRole("button", { name: /Cortado/ }).dblclick();
    await pagina.waitForURL(new RegExp(`/catalogo/familias/${FAMILIA}$`));
    await pagina.waitForLoadState("networkidle");
    await pagina.getByText("Cortado", { exact: true }).waitFor();
    expect(await miembrosVigentes()).toBe(1);
    expect(await auditoriasDe("PRODUCTO_AGREGADO_A_FAMILIA")).toBe(1);

    // «Hay cambios sin guardar» con solo el nombre cambiado: se ve sin bajar, en el celular y en la computadora, y se va al guardar.
    const campo = pagina.getByLabel("Nombre dentro de la familia");
    const aviso = pagina.getByText("Hay cambios sin guardar");
    for (const [ancho, nombre] of [
      [390, "Chico"],
      [1280, ""],
    ] as const) {
      await pagina.setViewportSize({ width: ancho, height: 500 });
      expect(await aviso.count()).toBe(0);
      await campo.fill(nombre);
      await aviso.waitFor();
      const caja = await aviso.boundingBox();
      expect((caja?.y ?? 500) + (caja?.height ?? 0)).toBeLessThanOrEqual(500);
      await campo.locator("xpath=ancestor::form").getByRole("button", { name: "Guardar" }).click();
      await aviso.waitFor({ state: "hidden" });
      await pagina.waitForLoadState("networkidle");
    }
    await pagina.setViewportSize({ width: 1280, height: 720 });
    expect(vigilante.tomar()).toEqual([]);
  });

  it("«Quitar» pregunta primero: «No» vuelve atrás sin cambiar nada; «Sí, quitar» lo saca, el producto sigue existiendo y el vínculo queda terminado", async () => {
    await pagina.getByRole("button", { name: "Quitar", exact: true }).click();
    await pagina.getByText("¿Quitar? Sale suelto en la carta y en el POS.").waitFor();
    await pagina.getByRole("button", { name: "No", exact: true }).click();
    await pagina.getByRole("button", { name: "Quitar", exact: true }).waitFor();
    expect(await miembrosVigentes()).toBe(1);

    await pagina.getByRole("button", { name: "Quitar", exact: true }).click();
    await pagina.getByRole("button", { name: "Sí, quitar", exact: true }).dblclick();
    await expect.poll(miembrosVigentes).toBe(0);
    await pagina.waitForLoadState("networkidle");
    await expect.poll(() => pagina.getByText("Cortado", { exact: true }).count()).toBe(0);
    expect(
      (await mundo.mundo.dueno.query("select 1 from producto where id = $1", [producto])).rowCount,
    ).toBe(1);
    expect(await auditoriasDe("PRODUCTO_QUITADO_DE_FAMILIA")).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("la entrada «Familias» figura en el menú de Catálogo", async () => {
    await pagina.goto(`${mundo.url}/cuenta`);
    await pagina.waitForLoadState("networkidle");
    await abrirElMenuLateral(pagina);
    await menu().locator('a[href="/catalogo/familias"]').waitFor({ state: "attached" });
  });
});
