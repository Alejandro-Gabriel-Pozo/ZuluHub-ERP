import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { productoDeBase } from "../integracion/catalogo-apoyo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { abrirAreaDelMenu } from "./apoyo/menu";

/**
 * «CÓMO SE VENDE» de un producto (solo fracciones), de punta a punta en la app REAL construida y con un navegador real, entrando POR EL MENÚ como lo hace la persona: Catálogo → Productos → el producto →
 * marcar ½ y ⅛ → «Guardar» (con un doble toque) → el producto queda con esas porciones y el paso mínimo derivado (⅛, 0,125) → desmarcar todas → «Guardar» → vuelve «por unidad». Cada cambio deja UNA
 * entrada de auditoría. Lo que esta prueba ve y las de componentes y las de integración no: la página en el servidor (la perilla del plan, el permiso, la lectura de la base), la acción de servidor ligada
 * con `.bind` y que ningún componente rompa en el navegador (React #441).
 *
 * Los módulos `catalogo` y `vidriera` están «en desarrollo» en la app real: SOLO en el proceso de esta prueba se leen como «disponibles» (`apoyo/activar-modulos-en-desarrollo.mjs`); la empresa los
 * tiene activos por su plan, como pide el guard, y con la perilla `venta_por_fracciones_y_peso` encendida (extra de pago, apagado de base).
 */
const base = inject("baseDePruebas");
const CELULAR = { width: 390, height: 844 } as const;

describe.skipIf(base === null)("recorrido de «Cómo se vende» (fracciones)", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let producto = "";

  const forma = async () =>
    (
      await mundo.mundo.dueno.query<{ porciones: number[]; paso: string }>(
        "select porciones_ofrecidas as porciones, paso_minimo::text as paso from producto where empresa_id = $1 and id = $2",
        [mundo.empresa, producto],
      )
    ).rows[0];
  const auditorias = async () =>
    Number(
      (
        await mundo.mundo.dueno.query<{ n: string }>(
          "select count(*)::text as n from auditoria_empresa where empresa_id = $1 and entidad_id = $2 and accion = 'PRODUCTO_FORMA_DE_VENTA_CAMBIADA'",
          [mundo.empresa, producto],
        )
      ).rows[0]?.n,
    );
  const menu = () => pagina.getByRole("navigation", { name: "Navegación principal" });
  const casilla = (rotulo: string) => pagina.getByRole("checkbox", { name: rotulo, exact: true });
  /** El «Guardar» de «Cómo se vende» (la ficha tiene otro «Guardar», el de sus datos). */
  const guardarLaForma = () =>
    pagina
      .locator("form")
      .filter({ has: pagina.getByRole("group", { name: "Cómo se vende" }) })
      .getByRole("button", { name: "Guardar", exact: true });

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "vidriera"],
      perillas: { venta_por_fracciones_y_peso: { tipo: "INTERRUPTOR", encendida: true } },
      activarModulosEnDesarrollo: true,
    });
    producto = await productoDeBase(mundo.mundo.dueno, mundo.empresa, { nombre: "Muzzarella" });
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

  it("por el menú: Catálogo → Productos → el producto abre su ficha con «Cómo se vende» y sus tres porciones; ningún componente rompe", async () => {
    await pagina.goto(`${mundo.url}/cuenta`);
    await pagina.waitForLoadState("networkidle");
    await abrirAreaDelMenu(pagina, "Catálogo");
    await menu().locator('a[href="/catalogo/productos"]').dispatchEvent("click");
    await pagina.waitForURL(/\/catalogo\/productos$/);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("link", { name: /Muzzarella/ }).click();
    await pagina.waitForURL(new RegExp(`/catalogo/productos/${producto}$`));
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("group", { name: "Cómo se vende" }).waitFor();
    for (const rotulo of ["½", "¼", "⅛"]) expect(await casilla(rotulo).isChecked()).toBe(false);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("marcar ½ y ⅛ y «Guardar» con DOBLE TOQUE: queda con esas porciones, el paso mínimo es ⅛ (0,125) y hay una sola entrada de auditoría", async () => {
    await casilla("½").check();
    await casilla("⅛").check();
    await guardarLaForma().dblclick();
    await pagina.getByText("Paso mínimo: ⅛").waitFor();
    expect(await forma()).toEqual({ porciones: [2, 8], paso: "0.1250" });
    expect(await auditorias()).toBe(1);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("al volver a la ficha las porciones guardadas siguen marcadas", async () => {
    await pagina.reload();
    await pagina.waitForLoadState("networkidle");
    expect(await casilla("½").isChecked()).toBe(true);
    expect(await casilla("¼").isChecked()).toBe(false);
    expect(await casilla("⅛").isChecked()).toBe(true);
  });

  it("desmarcar todas y «Guardar»: vuelve «por unidad» (paso 1), sin «Paso mínimo», con otra entrada de auditoría", async () => {
    await casilla("½").uncheck();
    await casilla("⅛").uncheck();
    await guardarLaForma().click();
    await pagina.getByText("Paso mínimo", { exact: false }).waitFor({ state: "detached" });
    expect(await forma()).toEqual({ porciones: [], paso: "1.0000" });
    expect(await auditorias()).toBe(2);
    expect(vigilante.tomar()).toEqual([]);
  });
});
