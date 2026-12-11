import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { productoDeBase } from "../integracion/catalogo-apoyo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { abrirAreaDelMenu } from "./apoyo/menu";

/**
 * «DESACTIVAR» y «REACTIVAR» un producto, de punta a punta en la app REAL construida y con un navegador real, entrando POR EL MENÚ como lo hace la persona: Catálogo → Productos → el producto →
 * «Desactivar» (con un doble toque) → el producto queda desactivado (la ficha muestra «Desactivado» y «Reactivar», la lista lo marca) → «Reactivar» → vuelve a estar activo. Nada se borra: la fila
 * y su historia quedan, y cada cambio deja UNA entrada de auditoría. Lo que esta prueba ve y las de componentes y las de integración no: la página en el servidor (permisos, lectura de la base), la
 * acción de servidor ligada con `.bind`, la lista que se vuelve a leer y que ningún componente rompa en el navegador (React #441).
 *
 * Los módulos `catalogo` y `vidriera` están «en desarrollo» en la app real: SOLO en el proceso de esta prueba se leen como «disponibles» (`apoyo/activar-modulos-en-desarrollo.mjs`); la empresa los
 * tiene activos por su plan, como pide el guard.
 */
const base = inject("baseDePruebas");
const CELULAR = { width: 390, height: 844 } as const;

describe.skipIf(base === null)("recorrido de Desactivar y Reactivar un producto", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let producto = "";

  const activo = async () =>
    (
      await mundo.mundo.dueno.query<{ activo: boolean }>(
        "select activo from producto where empresa_id = $1 and id = $2",
        [mundo.empresa, producto],
      )
    ).rows[0]?.activo;
  const auditorias = async (accion: string) =>
    Number(
      (
        await mundo.mundo.dueno.query<{ n: string }>(
          "select count(*)::text as n from auditoria_empresa where empresa_id = $1 and entidad_id = $2 and accion = $3",
          [mundo.empresa, producto, accion],
        )
      ).rows[0]?.n,
    );
  const menu = () => pagina.getByRole("navigation", { name: "Navegación principal" });
  const boton = (nombre: string) => pagina.getByRole("button", { name: nombre, exact: true });
  /** Catálogo → Productos desde el menú, como lo hace la persona (la entrada cuelga de un desplegable: el clic va directo al enlace). */
  const iraLaListaPorElMenu = async () => {
    await abrirAreaDelMenu(pagina, "Catálogo");
    await menu().locator('a[href="/catalogo/productos"]').dispatchEvent("click");
    await pagina.waitForURL(/\/catalogo\/productos$/);
    await pagina.waitForLoadState("networkidle");
  };

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "vidriera"],
      activarModulosEnDesarrollo: true,
    });
    producto = await productoDeBase(mundo.mundo.dueno, mundo.empresa, { nombre: "Medialuna" });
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

  it("por el menú: Catálogo → Productos → el producto abre su ficha con «Desactivar»; ningún componente rompe", async () => {
    await pagina.goto(`${mundo.url}/cuenta`);
    await pagina.waitForLoadState("networkidle");
    await iraLaListaPorElMenu();
    await pagina.getByRole("link", { name: /Medialuna/ }).click();
    await pagina.waitForURL(new RegExp(`/catalogo/productos/${producto}$`));
    await pagina.waitForLoadState("networkidle");
    await boton("Desactivar").waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("«Desactivar» con DOBLE TOQUE: el producto queda desactivado (marca y «Reactivar»), una sola entrada de auditoría y nada se borra", async () => {
    await boton("Desactivar").dblclick();
    await pagina.getByText("Desactivado", { exact: true }).waitFor();
    await boton("Reactivar").waitFor();
    expect(await activo()).toBe(false);
    expect(await auditorias("PRODUCTO_DESACTIVADO")).toBe(1);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("la lista (otra vez por el menú) lo marca «Desactivado» y conserva su fila", async () => {
    await iraLaListaPorElMenu();
    const fila = pagina.getByRole("link", { name: /Medialuna/ });
    await fila.waitFor();
    // La marca está en la tarjeta del producto (el filtro de estado también tiene una opción «Desactivado», oculta).
    await pagina
      .locator("li")
      .filter({ hasText: "Medialuna" })
      .getByText("Desactivado", { exact: true })
      .waitFor();
  });

  it("«Reactivar» lo devuelve: activo otra vez, la marca desaparece y queda UNA entrada de auditoría de cada cambio", async () => {
    await pagina.getByRole("link", { name: /Medialuna/ }).click();
    await pagina.waitForURL(new RegExp(`/catalogo/productos/${producto}$`));
    await pagina.waitForLoadState("networkidle");
    await boton("Reactivar").dblclick();
    await boton("Desactivar").waitFor();
    expect(await activo()).toBe(true);
    expect(await pagina.getByText("Desactivado", { exact: true }).count()).toBe(0);
    expect(await auditorias("PRODUCTO_REACTIVADO")).toBe(1);
    expect(await auditorias("PRODUCTO_DESACTIVADO")).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });
  const claseDelProducto = async () =>
    (
      await mundo.mundo.dueno.query<{ clase_de_uso: string }>(
        "select clase_de_uso from producto where empresa_id = $1 and id = $2",
        [mundo.empresa, producto],
      )
    ).rows[0]?.clase_de_uso;

  it("«Cambiar clase» con DOBLE TOQUE: el producto vendible pasa a reventa, una sola entrada de auditoría y la ficha ya no muestra el estado viejo", async () => {
    await boton("Cambiar clase").waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await boton("Cambiar clase").dblclick();
    await pagina.getByText("Reventa", { exact: true }).first().waitFor();
    expect(await claseDelProducto()).toBe("REVENTA");
    expect(await auditorias("PRODUCTO_CLASE_CAMBIADA")).toBe(1);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });
});
