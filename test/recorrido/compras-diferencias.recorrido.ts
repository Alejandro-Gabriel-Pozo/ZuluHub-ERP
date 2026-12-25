import { randomUUID } from "node:crypto";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { comprobanteDeBase, proveedorDeBase, recepcionDeBase } from "../integracion/compras-apoyo";
import { productoDeBase } from "../integracion/catalogo-apoyo";
import { abrirAreaDelMenu } from "./apoyo/menu";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «Diferencias de compra» en la app REAL: del menú a la lista, «Resolver» con un DOBLE CLIC real es UNA resolución. La diferencia se siembra con SQL del dueño (sin sus disparadores): cómo nace al conciliar lo
 * prueban las pruebas de integración.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de «Diferencias de compra»", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let recepcion: string;

  const contar = async (sql: string) =>
    Number((await mundo.mundo.dueno.query<{ n: string }>(sql, [mundo.empresa])).rows[0]?.n);

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "clientes", "compras", "stock", "caja"],
      perillas: {
        recepcion_separada: { tipo: "INTERRUPTOR", encendida: true },
        conciliacion_de_tres_vias: { tipo: "INTERRUPTOR", encendida: true },
      },
      activarModulosEnDesarrollo: true,
    });
    const c = mundo.mundo.dueno;
    const persona = (
      await c.query<{ persona_id: string }>(
        "select persona_id from membresia where empresa_id = $1 limit 1",
        [mundo.empresa],
      )
    ).rows[0]?.persona_id as string;
    const m = { empresa: mundo.empresa, persona };
    await c.query(
      "insert into configuracion_de_compras (empresa_id, nivel) values ($1, 'TRES_VIAS') on conflict (empresa_id) do update set nivel = 'TRES_VIAS'",
      [mundo.empresa],
    );
    const proveedor = await proveedorDeBase(c, m, "Distribuidora Central");
    const factura = await comprobanteDeBase(c, m, proveedor, { tipo: "FACTURA_A", neto: 1000 });
    await c.query("begin");
    await c.query("set local session_replication_role = replica");
    await c.query(
      `insert into diferencia_de_compra (id, empresa_id, conciliacion_id, tipo, comprobante_id, cantidad_de_diferencia, importe_de_diferencia, dentro_de_tolerancia, base_de_comparacion)
       values ($1, $2, $3, 'FACTURADO_DISTINTO_DE_LO_RECIBIDO', $4, 400, 500, false, 'NETO')`,
      [randomUUID(), mundo.empresa, randomUUID(), factura],
    );
    // La segunda ya está esperando su nota de crédito, que está cargada.
    await c.query(
      `insert into diferencia_de_compra (id, empresa_id, conciliacion_id, tipo, comprobante_id, cantidad_de_diferencia, importe_de_diferencia, dentro_de_tolerancia, base_de_comparacion, estado, resolucion, motivo, pedida_por, pedida_en)
       values ($1, $2, $3, 'FACTURADO_DISTINTO_DE_LO_RECIBIDO', $4, 4, 5, false, 'NETO', 'ESPERANDO_DOCUMENTO', 'NOTA_DE_CREDITO', 'Se pide', $5, now())`,
      [randomUUID(), mundo.empresa, randomUUID(), factura, persona],
    );
    await c.query("commit");
    // La compra de esa factura, para poder llegar a «Declarar pago».
    const sucursal = (
      await c.query<{ id: string }>("select id from sucursal where empresa_id = $1 limit 1", [
        mundo.empresa,
      ])
    ).rows[0]?.id as string;
    const producto = await productoDeBase(c, mundo.empresa, {
      nombre: "Harina",
      clase: "MATERIA_PRIMA",
    });
    recepcion = await recepcionDeBase(c, { ...m, sucursal }, proveedor, producto);
    await c.query("begin");
    await c.query("set local session_replication_role = replica");
    await c.query(
      `insert into linea_de_comprobante (empresa_id, comprobante_id, numero, descripcion, unidad, cantidad_facturada, precio_neto, alicuota, neto_de_linea, iva_de_linea,
       recepcion_id, linea_de_recepcion) values ($1, $2, 2, 'Harina', 'kg', 10, 100, '21', 1000, 210, $3, 1)`,
      [mundo.empresa, factura, recepcion],
    );
    await c.query("commit");
    await comprobanteDeBase(c, m, proveedor, { tipo: "NOTA_CREDITO_A", neto: 1000 });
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

  it("menú → diferencias abiertas → «Resolver» con DOBLE CLIC es UNA resolución y sale de la lista", async () => {
    await pagina.goto(`${mundo.url}/compras/diferencias`);
    await pagina.waitForLoadState("networkidle");
    const menu = await abrirAreaDelMenu(pagina, "Compras");
    expect(
      await menu.getByRole("link", { name: "Ver las diferencias de compra" }).getAttribute("href"),
    ).toBe("/compras/diferencias");
    await pagina.keyboard.press("Escape");
    await pagina.getByText("Cantidad distinta").waitFor();
    const resolver = "Resolver una diferencia de compra";
    await pagina.getByRole("button", { name: resolver, exact: true }).click();
    const hoja = pagina.getByRole("dialog");
    await hoja.getByLabel(resolver).selectOption({ label: "Se acepta" });
    await hoja.getByLabel("Motivo").fill("Se habló con el proveedor");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await hoja.getByRole("button", { name: resolver, exact: true }).dblclick();
    await pagina.getByText("Sin resultados").waitFor();
    expect(
      await contar(
        "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = 'DIFERENCIA_DE_COMPRA_RESUELTA'",
      ),
    ).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("«Declarar pago» de la factura con una diferencia esperando documento avisa y deja el botón en su lugar", async () => {
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
    await pagina.goto(`${mundo.url}/compras/${recepcion}/pago`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByText("La factura tiene diferencias sin resolver.").waitFor();
    expect(await pagina.getByRole("button", { name: "Declarar pago" }).count()).toBe(1);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("menú → «Esperando documento» → «Vincular documento» con DOBLE CLIC es UN vínculo y la diferencia queda resuelta", async () => {
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
    await pagina.goto(`${mundo.url}/compras/diferencias?estado=ESPERANDO_DOCUMENTO`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("link", { name: "Vincular documento" }).click();
    await pagina.waitForURL(/\/compras\/diferencias\/[0-9a-f-]{36}$/);
    const id = pagina.url().split("/").at(-1) ?? "";
    await pagina.goto(`${mundo.url}/compras/diferencias/${id}`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByLabel("Vincular documento").selectOption({ index: 1 });
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await pagina.getByRole("button", { name: "Vincular documento", exact: true }).dblclick();
    await pagina.waitForURL(/\/compras\/diferencias$/);
    expect(
      await contar("select count(*) as n from vinculo_de_diferencia where empresa_id = $1"),
    ).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("diferencias → tolerancias: «Guardar» con DOBLE CLIC es UN cambio y queda cargado", async () => {
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
    await pagina.goto(`${mundo.url}/compras/diferencias`);
    await pagina.waitForLoadState("networkidle");
    await pagina
      .getByRole("link", { name: "Configurar las tolerancias de las diferencias de compra" })
      .click();
    await pagina.waitForURL(/\/compras\/diferencias\/tolerancias$/);
    await pagina.goto(`${mundo.url}/compras/diferencias/tolerancias`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByLabel("Precio (%)").pressSequentially("2,5");
    await pagina.getByLabel("Importe máximo").pressSequentially("1000");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    const guardado = pagina.waitForResponse((r) => r.request().method() === "POST");
    await pagina.getByRole("button", { name: "Guardar", exact: true }).dblclick();
    await (await guardado).finished();
    await expect
      .poll(() =>
        contar(
          "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = 'TOLERANCIAS_DE_COMPRAS_CAMBIADAS'",
        ),
      )
      .toBe(1);
    await pagina.waitForLoadState("networkidle");
    await expect.poll(() => pagina.getByLabel("Precio (%)").inputValue()).toBe("2,5");
    expect(vigilante.tomar()).toEqual([]);
  });
});
