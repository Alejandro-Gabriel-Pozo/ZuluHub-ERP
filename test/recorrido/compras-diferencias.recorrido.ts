import { randomUUID } from "node:crypto";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { comprobanteDeBase, proveedorDeBase } from "../integracion/compras-apoyo";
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

  const contar = async (sql: string) =>
    Number((await mundo.mundo.dueno.query<{ n: string }>(sql, [mundo.empresa])).rows[0]?.n);

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "clientes", "compras", "stock"],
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
    const proveedor = await proveedorDeBase(c, m, "Distribuidora Central");
    const factura = await comprobanteDeBase(c, m, proveedor, { tipo: "FACTURA_A", neto: 1000 });
    await c.query("begin");
    await c.query("set local session_replication_role = replica");
    await c.query(
      `insert into diferencia_de_compra (id, empresa_id, conciliacion_id, tipo, comprobante_id, cantidad_de_diferencia, importe_de_diferencia, dentro_de_tolerancia, base_de_comparacion)
       values ($1, $2, $3, 'FACTURADO_DISTINTO_DE_LO_RECIBIDO', $4, 400, 500, false, 'NETO')`,
      [randomUUID(), mundo.empresa, randomUUID(), factura],
    );
    await c.query("commit");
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
});
