import { randomUUID } from "node:crypto";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { productoDeBase } from "../integracion/catalogo-apoyo";
import { grupoDeBase, opcionDeBase } from "../integracion/catalogo-apoyo";
import { depositoDeBase } from "../integracion/stock-apoyo";
import { abrirAreaDelMenu } from "./apoyo/menu";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «PRODUCCIÓN» y «QUÉ CONSUME» de punta a punta en la app REAL con un navegador real: por el menú de Catálogo a la lista de órdenes, «Nueva orden» con doble clic (queda UNA sola orden y aparece en la
 * lista); y desde la ficha de un producto, sus opciones, «Qué consume», cargar un insumo y guardar con doble clic (queda UN solo renglón de consumo). Los módulos están «en desarrollo»: SOLO en el
 * proceso de esta prueba se leen como «disponibles». Los productos, la receta y los depósitos se siembran como dueño de la base.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de producción y de qué consume cada opción", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let hamburguesa = "";
  let grupo = "";
  let mayonesa = "";

  const ir = async (ruta: string) => {
    const respuesta = await pagina.goto(`${mundo.url}${ruta}`);
    await pagina.waitForLoadState("networkidle");
    return respuesta;
  };
  const consulta = async <T extends Record<string, unknown>>(texto: string, p: unknown[] = []) =>
    (await mundo.mundo.dueno.query<T>(texto, p)).rows;
  const contar = async (tabla: string) =>
    Number(
      (
        await consulta<{ n: string }>(
          `select count(*)::text as n from ${tabla} where empresa_id = $1`,
          [mundo.empresa],
        )
      )[0]?.n,
    );

  const articulo = async (nombre: string, clase: "MATERIA_PRIMA" | "ELABORADO") => {
    const producto = await productoDeBase(mundo.mundo.dueno, mundo.empresa, {
      nombre,
      clase,
      unidadBase: "KILOGRAMO",
      dimension: "MASA",
    });
    const id = randomUUID();
    await consulta(
      "insert into articulo_de_stock (id, empresa_id, producto_id, unidad_de_stock_id, dimension) values ($1, $2, $3, 'KILOGRAMO', 'MASA')",
      [id, mundo.empresa, producto],
    );
    return { producto, articulo: id };
  };

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulos: ["facturacion", "catalogo", "stock", "produccion"],
      perillas: { produccion: { tipo: "INTERRUPTOR", encendida: true } },
      activarModulosEnDesarrollo: true,
    });
    const c = mundo.mundo.dueno;
    const persona = (
      await consulta<{ id: string }>(
        "select persona_id as id from membresia where empresa_id = $1 limit 1",
        [mundo.empresa],
      )
    )[0]?.id;
    const sucursal =
      (
        await consulta<{ id: string }>("select id from sucursal where empresa_id = $1 limit 1", [
          mundo.empresa,
        ])
      )[0]?.id ?? "";
    await depositoDeBase(c, { empresa: mundo.empresa, sucursal }, { deVenta: true });
    await depositoDeBase(c, { empresa: mundo.empresa, sucursal });

    const harina = await articulo("Harina", "MATERIA_PRIMA");
    const masa = await articulo("Masa", "ELABORADO");
    await consulta("begin");
    const composicion = (
      await consulta<{ id: string }>(
        "insert into composicion (empresa_id, producto_id, numero, rinde, creada_por, creada_en) values ($1, $2, 1, 1, $3, now()) returning id",
        [mundo.empresa, masa.producto, persona],
      )
    )[0]?.id;
    await consulta(
      "insert into componente_de_composicion (empresa_id, composicion_id, numero, articulo_id, cantidad, unidad_id, dimension) values ($1, $2, 1, $3, 0.5, 'KILOGRAMO', 'MASA')",
      [mundo.empresa, composicion, harina.articulo],
    );
    await consulta("commit");

    hamburguesa = await productoDeBase(c, mundo.empresa, { nombre: "Hamburguesa" });
    grupo = await grupoDeBase(c, mundo.empresa, hamburguesa, {
      clase: "ADICIONAL",
      nombre: "Salsas",
      admiteVarias: true,
      orden: 1,
    });
    await opcionDeBase(c, mundo.empresa, hamburguesa, grupo, { nombre: "Mayonesa", orden: 1 });
    mayonesa = (await articulo("Mayonesa base", "MATERIA_PRIMA")).producto;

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

  it("producción: por el menú a la lista, «Nueva orden» con doble clic deja UNA orden", async () => {
    await ir("/cuenta");
    await abrirAreaDelMenu(pagina, "Catálogo");
    await pagina
      .getByRole("navigation", { name: "Navegación principal" })
      .locator('a[href="/catalogo/produccion"]')
      .dispatchEvent("click");
    await pagina.waitForURL(`${mundo.url}/catalogo/produccion`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("link", { name: "Abiertas" }).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

    await pagina.getByRole("link", { name: "Nueva orden" }).click();
    await pagina.getByLabel("Cantidad a producir").fill("2");
    await pagina.getByRole("button", { name: "Abrir orden" }).dblclick();
    // Sin harina en el depósito, el control del stock puede pedir confirmación.
    const igual = pagina.getByRole("button", { name: "Producir igual" });
    const ficha = pagina.getByRole("heading", { name: /Orden 1/ });
    await igual.or(ficha).first().waitFor({ timeout: 30_000 });
    if (await igual.isVisible()) await igual.dblclick();
    await ficha.first().waitFor({ timeout: 30_000 });
    expect(await contar("orden_de_produccion")).toBe(1);

    await ir("/catalogo/produccion");
    await pagina.getByRole("link", { name: /Orden 1 .* Masa/ }).waitFor();
    expect(vigilante.tomar()).toEqual([]);
  });

  it("qué consume: de la ficha a las opciones, cargar un insumo y guardar con doble clic deja UN renglón", async () => {
    await ir(`/catalogo/productos/${hamburguesa}`);
    await pagina.getByRole("link", { name: "Opciones" }).click();
    await pagina.getByRole("link", { name: "Editar" }).click();
    await pagina.getByRole("link", { name: "Qué consume" }).click();
    await pagina.waitForURL(
      `${mundo.url}/catalogo/productos/${hamburguesa}/opciones/${grupo}/consumo`,
    );
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: /Agregar/ }).click();
    await pagina.getByLabel("Insumo").selectOption(mayonesa);
    await pagina.getByLabel(/^Cantidad/).fill("0,02");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await pagina.getByRole("button", { name: "Guardar" }).dblclick();
    await expect
      .poll(async () => contar("consumo_de_opcion"), { timeout: 30_000 })
      .toBeGreaterThan(0);
    await pagina.waitForLoadState("networkidle");
    expect(await contar("consumo_de_opcion")).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });
});
