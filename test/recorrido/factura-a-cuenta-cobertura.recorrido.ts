import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { crearEscenario } from "../integracion/facturacion-apoyo";
import { crearAsignacionDeBase } from "../integracion/fixtures-identidad";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { abrirAreaDelMenu } from "./apoyo/menu";
import { sembrarTicketsACuenta, type TicketsACuentaSembrados } from "./apoyo/tickets-a-cuenta";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «Con qué se cubrió y cuánto falta» en el detalle de una factura a cuenta, en la app REAL con un navegador real, una base real y ARCA simulada: la factura de un ticket vendido a cuenta, a la
 * que se llega por el menú, dice que no se cobró nada y cuánto falta; después de cobrar una parte desde la cuenta muestra el cobro como enlace; el operador (sin `cuenta_corriente.ver`) ve solo
 * lo que falta; saldada dice «Saldada»; y anulada por el total no muestra el bloque. Los pasos son secuenciales, como la persona. La venta y la caja se siembran por los casos de uso reales
 * (`apoyo/tickets-a-cuenta.ts`); las facturas a mano y de estadía dependen de la tarea que las carga a la cuenta y se prueban en integración.
 */
const base = inject("baseDePruebas");
const CELULAR = { width: 390, height: 844 } as const;

describe.skipIf(base === null)("recorrido: con qué se cubrió una factura a cuenta", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let sembrado: TicketsACuentaSembrados;
  let facturaId = "";
  let persona = "";
  let sucursal = "";

  const ir = async (ruta: string) => {
    await pagina.goto(`${mundo.url}${ruta}`);
    await pagina.waitForLoadState("networkidle");
  };
  const dueno = () => mundo.mundo.dueno;
  const una = async <T extends object>(texto: string, p: unknown[]): Promise<T> =>
    (await dueno().query<T>(texto, p)).rows[0] as T;
  const bloque = () => pagina.getByRole("region", { name: "Cuenta corriente" });
  const textoDelBloque = async () => (await bloque().innerText()).replace(/\s+/g, " ");
  /** Llega al detalle como la persona: el menú, «Comprobantes» y la factura de la lista. */
  const abrirPorElMenu = async () => {
    await ir("/");
    const menu = await abrirAreaDelMenu(pagina, "Ventas");
    await menu.getByRole("link", { name: "Comprobantes", exact: true }).click();
    await pagina.waitForURL(/\/facturacion\/comprobantes$/);
    await pagina.locator(`a[href$="/facturacion/comprobantes/${facturaId}"]`).first().click();
    await pagina.waitForURL(new RegExp(`/facturacion/comprobantes/${facturaId}$`));
    await pagina.waitForLoadState("networkidle");
  };
  const esperarAutorizado = async (consulta: string, parametros: unknown[]) => {
    await expect
      .poll(async () => (await dueno().query<{ estado: string }>(consulta, parametros)).rows, {
        timeout: 30_000,
      })
      .toEqual([{ estado: "AUTORIZADO" }]);
  };
  /** «Cobrar a cuenta» desde la ficha del cliente, por el importe tipeado. */
  const cobrar = async (tipeado: string, enElBoton: string) => {
    await ir(`/caja/cuenta-corriente/${sembrado.clienteId}/cobrar-a-cuenta`);
    await pagina.getByRole("textbox", { name: "Importe" }).fill(tipeado);
    await pagina.getByRole("button", { name: `Cobrar ${enElBoton}`, exact: true }).click();
    await pagina.getByText("Cobro registrado", { exact: true }).waitFor();
  };
  /** Cambia el rol: un disparador solo lo deja con un traspaso, así que lo siembra el dueño de la base sin disparadores (solo esta transacción). */
  const ponerRol = async (rol: "GERENTE" | "OPERADOR") => {
    const c = dueno();
    try {
      await c.query("begin");
      await c.query("set local session_replication_role = replica");
      await c.query("update membresia set rol = $3 where empresa_id = $1 and persona_id = $2", [
        mundo.empresa,
        persona,
        rol,
      ]);
      await c.query("commit");
    } catch (error) {
      await c.query("rollback");
      throw error;
    }
  };

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulos: ["facturacion", "catalogo", "caja", "ventas"],
      modulosAdicionales: ["clientes", "cuenta_corriente"],
    });
    const { cuit, tenant_id: tenant } = await una<{ cuit: string; tenant_id: string }>(
      "select cuit, tenant_id from empresa where id = $1",
      [mundo.empresa],
    );
    sucursal = (
      await una<{ id: string }>("select id from sucursal where empresa_id = $1 limit 1", [
        mundo.empresa,
      ])
    ).id;
    const { id: emisor } = await una<{ id: string }>(
      "select id from emisor where empresa_id = $1 and es_principal",
      [mundo.empresa],
    );
    persona = (
      await una<{ persona_id: string }>(
        "select persona_id from membresia where empresa_id = $1 limit 1",
        [mundo.empresa],
      )
    ).persona_id;
    await crearEscenario(dueno(), {
      mundo: { tenant, empresa: mundo.empresa, cuit, sucursal, persona, emisor },
      razonSocial: "Panadería Zulú SA",
    });
    sembrado = await sembrarTicketsACuenta(mundo, { precio: "1210.00", cantidad: 1 });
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

  it("la factura del ticket a cuenta, por el menú: nada cobrado todavía y lo que falta", async () => {
    const ticket = sembrado.tickets[0]?.ticketId as string;
    await ir(`/facturacion/comprobantes/emitir/venta/${ticket}`);
    // El cliente de la venta viene propuesto; a su ficha le faltan el domicilio y la condición de IVA.
    await pagina.getByRole("textbox", { name: "Domicilio" }).fill("Belgrano 100, Neuquén");
    await pagina
      .getByRole("combobox", { name: "Condición frente al IVA" })
      .selectOption({ label: "IVA Responsable Inscripto" });
    await pagina.getByRole("checkbox", { name: "Cuenta Corriente" }).check();
    await pagina.getByRole("button", { name: "Siguiente" }).click();
    await pagina.getByRole("button", { name: "Emitir factura" }).click();
    await pagina.waitForURL(/\/facturacion\/comprobantes\/[0-9a-f-]{36}$/);
    facturaId = /comprobantes\/([0-9a-f-]{36})/.exec(pagina.url())?.[1] as string;
    await esperarAutorizado("select estado from comprobante where id = $1", [facturaId]);
    await abrirPorElMenu();
    const texto = await textoDelBloque();
    expect(texto).toContain("A cuenta corriente $ 1.210,00");
    expect(texto).toContain("Todavía no se cobró nada de esta factura.");
    expect(texto).toContain("Falta cobrar $ 1.210,00");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("cobrada una parte: el cobro aparece como enlace a la cuenta, también a 360 px con letra 28", async () => {
    await cobrar("210", "$ 210,00");
    await abrirPorElMenu();
    expect(await textoDelBloque()).toContain("Falta cobrar $ 1.000,00");
    const enlace = bloque().getByRole("link", { name: /Cobranza · Efectivo/ });
    expect(await enlace.getAttribute("href")).toMatch(
      // Lleva la factura que se estaba mirando: «Volver», en la cuenta, regresa a ella.
      new RegExp(
        `/caja/cuenta-corriente/${sembrado.clienteId}\\?factura=[0-9a-f-]{36}#mov-[0-9a-f-]{36}$`,
      ),
    );
    await pagina.setViewportSize({ width: 360, height: 740 });
    await pagina.evaluate('document.documentElement.style.fontSize = "28px"');
    expect(
      await pagina.evaluate<number>("document.documentElement.scrollWidth"),
    ).toBeLessThanOrEqual(360);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await pagina.evaluate('document.documentElement.style.fontSize = ""');
    await pagina.setViewportSize(CELULAR);
    await enlace.click();
    await pagina.waitForURL(new RegExp(`/caja/cuenta-corriente/${sembrado.clienteId}`));
    expect(vigilante.tomar()).toEqual([]);
  });

  it("el operador, sin `cuenta_corriente.ver`, ve solo lo que falta: sin detalle ni enlaces", async () => {
    await ponerRol("OPERADOR");
    await crearAsignacionDeBase(dueno(), mundo.empresa, persona, sucursal);
    try {
      await ir(`/facturacion/comprobantes/${facturaId}`);
      const texto = await textoDelBloque();
      expect(texto).toContain("Falta cobrar $ 1.000,00");
      expect(texto).not.toContain("Cobranza");
      expect(texto).not.toContain("A cuenta corriente");
      expect(await bloque().getByRole("link").count()).toBe(0);
    } finally {
      await ponerRol("GERENTE");
    }
    vigilante.tomar();
  });

  it("cobrado el resto dice «Saldada»; anulada por el total, la factura no muestra el bloque", async () => {
    await cobrar("1000", "$ 1.000,00");
    await ir(`/facturacion/comprobantes/${facturaId}`);
    expect(await textoDelBloque()).toContain("Saldada");
    await ir(`/facturacion/comprobantes/${facturaId}/anular`);
    await pagina.getByRole("button", { name: "Siguiente" }).click();
    await pagina.getByLabel("Motivo (obligatorio)").fill("Se facturó mal");
    await pagina.getByRole("button", { name: "Anular comprobante" }).click();
    await esperarAutorizado("select estado from comprobante where comprobante_asociado_id = $1", [
      facturaId,
    ]);
    await ir(`/facturacion/comprobantes/${facturaId}`);
    await pagina.getByText("Anulación total").first().waitFor();
    expect(await bloque().count()).toBe(0);
    expect(vigilante.tomar()).toEqual([]);
  });
});
