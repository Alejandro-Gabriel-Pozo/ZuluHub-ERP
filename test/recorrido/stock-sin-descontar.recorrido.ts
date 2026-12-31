import { randomUUID } from "node:crypto";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { abrirAreaDelMenu } from "./apoyo/menu";

/**
 * «Ventas sin descontar» (DEC-STK-030) con la app REAL construida, un navegador y una base reales, entrando desde el menú. Previene lo que ninguna prueba de unidad ve: la pestaña que lleva a un 404, el botón que
 * rompe en el navegador o la acción de servidor que no llega. Descontar, los permisos, el aislamiento y la concurrencia los prueba `test/integracion/stock-ventas-sin-descontar.test.ts`; acá se ve el camino de la
 * persona gerente: sin pendientes lo dice, y un pendiente anotado sin detalle sale de la lista con «Ya lo ajusté» y su confirmación.
 */
const base = inject("baseDePruebas");
const CELULAR = { width: 390, height: 844 } as const;
const stockAbierto = (CATALOGO_DE_MODULOS.stock.estado as string) === "disponible";

describe.skipIf(base === null || !stockAbierto)("recorrido de ventas sin descontar", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, { modulos: ["facturacion", "catalogo", "stock"] });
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

  it("desde el menú «Stock» se llega a «Ventas sin descontar»; sin pendientes lo dice", async () => {
    await pagina.goto(`${mundo.url}/stock/depositos`);
    await pagina.waitForLoadState("networkidle");
    await abrirAreaDelMenu(pagina, "Catálogo");
    await pagina.getByRole("link", { name: "Stock", exact: true }).click();
    await pagina.waitForURL("**/stock/existencias");
    await pagina.getByRole("main").getByRole("link", { name: "Ventas sin descontar" }).click();
    await pagina.waitForURL("**/stock/sin-descontar");
    await pagina.getByText("No hay ventas sin descontar").waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("un pendiente sale de la lista con «Ya lo ajusté» y «Confirmar»", async () => {
    await mundo.mundo.dueno.query(
      `insert into auditoria_empresa (empresa_id, actor_persona_id, accion, entidad, entidad_id, despues)
       select $1, null, 'STOCK_NO_DESCONTADO', 'anulacion_de_item', $2,
              jsonb_build_object('productoId', $3::text, 'cantidades', jsonb_build_array('1.0000'), 'motivo', 'SIN_DEPOSITO_DE_VENTA', 'sucursalId', s.id::text)
         from sucursal s where s.empresa_id = $1 limit 1`,
      [mundo.empresa, randomUUID(), randomUUID()],
    );
    await pagina.goto(`${mundo.url}/stock/sin-descontar`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByText("No se puede recalcular: se anotó sin el detalle de la venta").waitFor();
    expect(await pagina.getByRole("button", { name: "Descontar" }).count()).toBe(0);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await pagina.getByRole("button", { name: "Ya lo ajusté" }).click();
    // La confirmación ignora el segundo toque del mismo gesto.
    await pagina.waitForTimeout(600);
    await pagina.getByRole("button", { name: "Confirmar" }).click();
    await pagina.getByText("No hay ventas sin descontar").waitFor();
    expect(vigilante.tomar()).toEqual([]);
  });
});
