import { randomUUID } from "node:crypto";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { productoDeBase } from "../integracion/catalogo-apoyo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { abrirAreaDelMenu } from "./apoyo/menu";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «NO OFRECER HOY» desde la pantalla de una sección, de punta a punta en la app REAL construida y con un navegador real, entrando POR EL MENÚ como lo hace la persona (Catálogo → Secciones → la sección): toca
 * «No ofrecer hoy» en un producto (con un doble toque), el producto sigue en su sección con su aviso «No se ofrece hoy», «Volver a ofrecer» lo devuelve, y «Quitar» sigue siendo otro botón que no se dispara. Lo que esta
 * prueba ve y las de componentes no: la página en el servidor (permisos, sucursal, lectura de la base), la acción de servidor y que el botón mande SU producto (con una función en `formAction` React no manda el nombre
 * del botón), las cabeceras de la app (CSP) y que ningún componente rompa en el navegador (React #441). Lo que queda escrito lo comprueba contra la base: una fila y una auditoría por cambio, nunca dos por el doble toque,
 * la sección del producto intacta y «Ocultar» (`oculto`) sin tocar.
 *
 * Los módulos `catalogo` y `vidriera` están «en desarrollo» en la app real: SOLO en el proceso de esta prueba se leen como «disponibles» (`apoyo/activar-modulos-en-desarrollo.mjs`); la empresa los tiene activos por su
 * plan, como pide el guard.
 */
const base = inject("baseDePruebas");
const CELULAR = { width: 390, height: 844 } as const;

describe.skipIf(base === null)("recorrido de «No ofrecer hoy»: del menú a la sección", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let seccion = "";
  let cafe = "";
  let tostado = "";

  const consultar = async (sql: string, id: string) =>
    Number((await mundo.mundo.dueno.query<{ n: string }>(sql, [mundo.empresa, id])).rows[0]?.n);
  const fueraDeCarta = (id: string) =>
    consultar(
      "select count(*)::text as n from disponibilidad_de_producto where empresa_id = $1 and producto_id = $2 and fuera_de_vidriera",
      id,
    );
  const filas = (id: string) =>
    consultar(
      "select count(*)::text as n from disponibilidad_de_producto where empresa_id = $1 and producto_id = $2",
      id,
    );
  const ocultos = (id: string) =>
    consultar(
      "select count(*)::text as n from disponibilidad_de_producto where empresa_id = $1 and producto_id = $2 and oculto",
      id,
    );
  const auditorias = (id: string, accion: string) =>
    consultar(
      `select count(*)::text as n from auditoria_empresa where empresa_id = $1 and entidad_id = $2 and accion = '${accion}'`,
      id,
    );
  const seccionDe = async (id: string) =>
    (
      await mundo.mundo.dueno.query<{ seccion_de_vidriera_id: string | null }>(
        "select seccion_de_vidriera_id from producto where empresa_id = $1 and id = $2",
        [mundo.empresa, id],
      )
    ).rows[0]?.seccion_de_vidriera_id;
  const menu = () => pagina.getByRole("navigation", { name: "Navegación principal" });
  const boton = (nombre: string) => pagina.getByRole("button", { name: nombre, exact: true });
  const tarjeta = (nombre: string) => pagina.locator("li").filter({ hasText: nombre });

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "vidriera"],
      activarModulosEnDesarrollo: true,
    });
    seccion = randomUUID();
    await mundo.mundo.dueno.query(
      "insert into seccion_de_vidriera (id, empresa_id, nombre, nombre_clave, orden) values ($1, $2, 'Desayunos', 'desayunos', 0)",
      [seccion, mundo.empresa],
    );
    cafe = await productoDeBase(mundo.mundo.dueno, mundo.empresa, { nombre: "Cafe con leche" });
    tostado = await productoDeBase(mundo.mundo.dueno, mundo.empresa, { nombre: "Tostado" });
    await mundo.mundo.dueno.query(
      "update producto set seccion_de_vidriera_id = $3 where empresa_id = $1 and id = any($2::uuid[])",
      [mundo.empresa, [cafe, tostado], seccion],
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

  it("por el menú: Catálogo → Secciones → la sección muestra «No ofrecer hoy» en cada producto; ningún componente rompe", async () => {
    await pagina.goto(`${mundo.url}/cuenta`);
    await pagina.waitForLoadState("networkidle");
    await abrirAreaDelMenu(pagina, "Catálogo");
    await menu().locator('a[href="/catalogo/secciones"]').dispatchEvent("click");
    await pagina.waitForURL(/\/catalogo\/secciones$/);
    await pagina.getByRole("link", { name: "Desayunos" }).click();
    await pagina.waitForURL(new RegExp(`/catalogo/secciones/${seccion}$`));
    await pagina.waitForLoadState("networkidle");
    await boton("No ofrecer hoy Cafe con leche").waitFor();
    await boton("No ofrecer hoy Tostado").waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("«No ofrecer hoy» con DOBLE TOQUE: el producto queda fuera de la carta en el local, una fila y una auditoría; el otro producto, su sección y «Ocultar» no cambian", async () => {
    await boton("No ofrecer hoy Cafe con leche").dblclick();
    await tarjeta("Cafe con leche").getByText("No se ofrece hoy", { exact: true }).waitFor();
    await boton("Volver a ofrecer Cafe con leche").waitFor();
    expect(await fueraDeCarta(cafe)).toBe(1);
    expect(await filas(cafe)).toBe(1);
    expect(await ocultos(cafe)).toBe(0);
    expect(await auditorias(cafe, "PRODUCTO_FUERA_DE_LA_CARTA")).toBe(1);
    expect(await seccionDe(cafe)).toBe(seccion);
    // El otro producto, intacto.
    expect(await filas(tostado)).toBe(0);
    await boton("No ofrecer hoy Tostado").waitFor();
    // Sigue en su lugar en la sección (no desapareció de la lista) y «Quitar» sigue siendo otro botón.
    await boton("Quitar Cafe con leche").waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("«Volver a ofrecer» lo devuelve a la carta: no queda ninguno fuera y el aviso desaparece", async () => {
    await boton("Volver a ofrecer Cafe con leche").click();
    await boton("No ofrecer hoy Cafe con leche").waitFor();
    expect(await fueraDeCarta(cafe)).toBe(0);
    expect(await auditorias(cafe, "PRODUCTO_VUELTO_A_LA_CARTA")).toBe(1);
    expect(await tarjeta("Cafe con leche").getByText("No se ofrece hoy").count()).toBe(0);
    expect(await seccionDe(cafe)).toBe(seccion);
  });

  it("tocar «No ofrecer hoy» de un producto no dispara «Quitar» ni afecta a otro: el producto sigue en la sección", async () => {
    await boton("No ofrecer hoy Tostado").click();
    await boton("Volver a ofrecer Tostado").waitFor();
    expect(await seccionDe(tostado)).toBe(seccion);
    expect(await fueraDeCarta(tostado)).toBe(1);
    expect(await fueraDeCarta(cafe)).toBe(0);
    expect(await boton("Quitar Tostado").count()).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });
});
