import { randomUUID } from "node:crypto";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { abrirAreaDelMenu } from "./apoyo/menu";

/**
 * «PARA REVISAR» de punta a punta en la app REAL: desde el menú de «Ventas», sin excepciones lo dice; con una excepción de una venta a cuenta
 * anulada, la muestra. El registro de auditoría y el ticket se siembran en la base.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de «Para revisar»: del menú a la lista", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "caja", "ventas"],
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

  it("del menú «Ventas» a «Para revisar»: sin excepciones lo dice; con una, la muestra", async () => {
    await pagina.goto(`${mundo.url}/ventas/tickets-del-dia`);
    await pagina.waitForLoadState("networkidle");
    await abrirAreaDelMenu(pagina, "Ventas");
    await pagina.getByRole("link", { name: "Para revisar", exact: true }).click();
    await pagina.getByText("No hay nada para revisar.").waitFor();
    expect(new URL(pagina.url()).pathname).toBe("/para-revisar");

    const c = mundo.mundo.dueno;
    const filas = async (texto: string, p: unknown[]) =>
      (await c.query<{ id: string }>(texto, p)).rows[0]?.id;
    const sucursal = await filas("select id from sucursal where empresa_id = $1 limit 1", [
      mundo.empresa,
    ]);
    const persona = await filas(
      "select persona_id as id from membresia where empresa_id = $1 limit 1",
      [mundo.empresa],
    );
    const ticket = randomUUID();
    await c.query("begin");
    await c.query("set local session_replication_role = replica");
    await c.query(
      `insert into ticket (id, empresa_id, sucursal_id, cuenta_id, numero, fecha_negocio, estado, total, ejemplar_vigente, cargado_a_parte_id, emitido_por, emitido_en)
       values ($1, $2, $3, gen_random_uuid(), 7, current_date, 'ANULADO', 800, 1, gen_random_uuid(), $4, now())`,
      [ticket, mundo.empresa, sucursal, persona],
    );
    await c.query(
      `insert into auditoria_empresa (empresa_id, actor_persona_id, accion, entidad, entidad_id)
       values ($1, $2, 'TICKET_ANULADO', 'ticket', $3)`,
      [mundo.empresa, persona, ticket],
    );
    // Una del sistema (sin persona): la puede marcar quien mira. La de arriba es suya y no.
    await c.query(
      `insert into auditoria_empresa (empresa_id, accion, entidad, entidad_id) values ($1, 'TICKET_ANULADO', 'ticket', $2)`,
      [mundo.empresa, ticket],
    );
    await c.query("commit");

    await pagina.reload();
    await pagina.getByRole("cell", { name: "A cuenta corriente", exact: true }).first().waitFor();
    await pagina
      .getByRole("cell", { name: /^Ticket 7 · .*800,00$/ })
      .first()
      .waitFor();
    // La suya se ve en la misma lista, sin botón, diciendo quién la resuelve, y se cuenta aparte.
    await pagina.getByText("La revisa otra persona", { exact: true }).waitFor();
    await pagina.getByText("Sin revisar: 1 · Tuyas sin revisar: 1", { exact: true }).waitFor();
    const marcar = pagina.getByRole("button", { name: "Marcar como revisado", exact: true });
    expect(await marcar.count()).toBe(1);
    await marcar.click();
    const desmarcar = pagina.getByRole("button", { name: "Desmarcar", exact: true });
    await desmarcar.waitFor();
    await desmarcar.click();
    await marcar.waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

    // En el teléfono, con letra grande: nada se sale de la pantalla y «Ver más» es del tamaño de un dedo (aparece con más de una página).
    await c.query(
      `insert into auditoria_empresa (empresa_id, accion, entidad, entidad_id)
       select $1, 'TICKET_ANULADO', 'ticket', $2 from generate_series(1, 60)`,
      [mundo.empresa, ticket],
    );
    for (const ancho of [390, 360]) {
      for (const letra of [16, 28]) {
        await pagina.setViewportSize({ width: ancho, height: 740 });
        await pagina.reload();
        await pagina.evaluate(`document.documentElement.style.fontSize = "${letra}px"`);
        const verMas = pagina.getByRole("link", { name: "Ver más", exact: true });
        await verMas.waitFor();
        expect((await verMas.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
        expect(
          await pagina.evaluate(
            "document.documentElement.scrollWidth - document.documentElement.clientWidth",
          ),
          `${ancho}px, letra ${letra}`,
        ).toBeLessThanOrEqual(0);
        expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      }
    }
    expect(vigilante.tomar()).toEqual([]);
  });
});
