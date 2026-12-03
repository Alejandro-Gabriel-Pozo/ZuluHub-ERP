import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * La carga rápida de productos, de punta a punta en la app REAL construida y con un navegador real (DEC-PRO-013): el gerente parte de la lista de Productos, toca «Carga rápida», carga dos productos
 * (una materia prima y una reventa) y guarda con un DOBLE toque: el servidor lo lleva a la lista y queda UN producto y UN artículo de stock por fila (el doble toque no duplica); con el mismo nombre otra
 * vez, la fila queda marcada con el error y no se crea otro. Lo que esta prueba ve y las de componentes no: la página en el servidor (permisos, módulo), la acción de servidor, la redirección y las
 * cabeceras de la app (CSP). Lo que queda escrito lo comprueba contra la base.
 */
const base = inject("baseDePruebas");
const abierto =
  (CATALOGO_DE_MODULOS.catalogo.estado as string) === "disponible" &&
  (CATALOGO_DE_MODULOS.stock.estado as string) === "disponible";

describe.skipIf(base === null || !abierto)("recorrido de la carga rápida de productos", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;

  const contar = async (sql: string, parametros: unknown[]) =>
    Number((await mundo.mundo.dueno.query<{ n: string }>(sql, parametros)).rows[0]?.n);
  const productos = (nombre: string) =>
    contar("select count(*)::text as n from producto where empresa_id = $1 and nombre = $2", [
      mundo.empresa,
      nombre,
    ]);
  const articulos = (nombre: string) =>
    contar(
      `select count(*)::text as n from articulo_de_stock a join producto p on p.id = a.producto_id
        where a.empresa_id = $1 and p.nombre = $2 and a.activo`,
      [mundo.empresa, nombre],
    );

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulos: ["facturacion", "catalogo", "stock"],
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

  it("desde Productos, «Carga rápida» abre las filas; ningún componente rompe", async () => {
    const r = await pagina.goto(`${mundo.url}/catalogo/productos`);
    await pagina.waitForLoadState("networkidle");
    expect(r?.status()).toBe(200);
    await pagina.getByRole("link", { name: "Carga rápida", exact: true }).click();
    await pagina.getByRole("button", { name: "Guardar", exact: true }).waitFor();
    expect(pagina.url()).toContain("/catalogo/productos/carga-rapida");
    expect(await pagina.getByLabel("¿Qué es?", { exact: true }).inputValue()).toBe("MATERIA_PRIMA");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("carga dos filas y guarda con DOBLE toque: queda UN producto y UN artículo por fila y vuelve a la lista", async () => {
    await pagina.getByLabel("Nombre", { exact: true }).fill("Harina 000");
    await pagina.getByRole("button", { name: "Agregar", exact: true }).click();
    await pagina.getByLabel("¿Qué es?", { exact: true }).nth(1).selectOption("REVENTA");
    await pagina.getByLabel("Nombre", { exact: true }).nth(1).fill("Gaseosa cola");
    // Se espera la respuesta de la acción antes de seguir: si no, la base se lee antes de que se escriba.
    const respuesta = pagina.waitForResponse((r) => r.request().method() === "POST");
    await pagina.getByRole("button", { name: "Guardar", exact: true }).dblclick();
    await respuesta;
    await pagina.waitForURL(/\/catalogo\/productos(\?|$)/);
    await pagina.waitForLoadState("networkidle");
    expect(await productos("Harina 000")).toBe(1);
    expect(await productos("Gaseosa cola")).toBe(1);
    expect(await articulos("Harina 000")).toBe(1);
    expect(await articulos("Gaseosa cola")).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("un nombre repetido deja la fila marcada con el error del alta y no crea otro producto", async () => {
    await pagina.goto(`${mundo.url}/catalogo/productos/carga-rapida`);
    await pagina.getByLabel("Nombre", { exact: true }).fill("Harina 000");
    await pagina.getByRole("button", { name: "Guardar", exact: true }).click();
    await pagina.getByRole("alert").waitFor();
    expect(pagina.url()).toContain("/catalogo/productos/carga-rapida");
    expect(await pagina.getByLabel("Nombre", { exact: true }).inputValue()).toBe("Harina 000");
    expect(await productos("Harina 000")).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });
});
