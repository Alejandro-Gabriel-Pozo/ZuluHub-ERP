import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { precioDeBase, productoDeBase } from "../integracion/catalogo-apoyo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { abrirAreaDelMenu } from "./apoyo/menu";
import { fijarElCorteDelRecorrido } from "./apoyo/corte-de-jornada";

/**
 * «ANULACIONES» de punta a punta en la app REAL: se cobra una venta, se anula el ticket y, desde el menú de «Ventas», el informe lo muestra en los tres bloques con la sucursal elegida y los últimos 30 días; otro período sin nada dice que no
 * hay anulaciones; un período demasiado largo responde el genérico. La sesión de caja se siembra en la base (abrir la caja es otra pantalla).
 */
const base = inject("baseDePruebas");
const DESDE = "2026-01-01T00:00:00.000Z";

describe.skipIf(base === null)("recorrido de anulaciones: del menú al informe", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;

  const ir = async (ruta: string) => {
    await pagina.goto(`${mundo.url}${ruta}`);
    await pagina.waitForLoadState("networkidle");
  };
  const consulta = async <T extends Record<string, unknown>>(texto: string, p: unknown[] = []) =>
    (await mundo.mundo.dueno.query<T>(texto, p)).rows;

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "caja", "ventas"],
      activarModulosEnDesarrollo: true,
    });
    const c = mundo.mundo.dueno;
    const medialuna = await productoDeBase(c, mundo.empresa, { nombre: "Medialuna" });
    await precioDeBase(c, {
      empresa: mundo.empresa,
      producto: medialuna,
      precio: "800.00",
      desde: DESDE,
    });
    const sucursal = (
      await consulta<{ id: string }>("select id from sucursal where empresa_id = $1 limit 1", [
        mundo.empresa,
      ])
    )[0]?.id;
    const persona = (
      await consulta<{ persona_id: string }>(
        "select persona_id from membresia where empresa_id = $1 limit 1",
        [mundo.empresa],
      )
    )[0]?.persona_id;
    const caja = (
      await consulta<{ id: string }>(
        "insert into caja (empresa_id, sucursal_id, nombre) values ($1, $2, 'Caja 1') returning id",
        [mundo.empresa, sucursal],
      )
    )[0]?.id;
    await c.query(
      "insert into medio_de_pago (empresa_id, tipo) values ($1, 'EFECTIVO') on conflict do nothing",
      [mundo.empresa],
    );
    // Un disparador exige que la sesión la abra la persona del contexto firmado: acá la siembra el dueño de la base, sin disparadores (solo esta transacción).
    const corte = await fijarElCorteDelRecorrido(c, mundo.empresa);
    try {
      await c.query("begin");
      await c.query("set local session_replication_role = replica");
      await c.query(
        `insert into sesion_caja (empresa_id, caja_id, fecha_negocio, hora_de_corte, zona_horaria, abierta_en, abierta_por, clave_idempotencia, huella)
         values ($1, $2, ((now() at time zone 'America/Argentina/Buenos_Aires') - $6::time::interval)::date, $6::time, 'America/Argentina/Buenos_Aires', now(), $3, $4, $5)`,
        [mundo.empresa, caja, persona, `recorrido-${"a".repeat(20)}`, "0".repeat(64), corte],
      );
      await c.query("commit");
    } catch (error) {
      await c.query("rollback");
      throw error;
    }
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

  it("se cobra una venta y se anula el ticket", async () => {
    await ir("/ventas/venta-rapida");
    await pagina.getByRole("button", { name: /^Medialuna/ }).click();
    await expect.poll(() => pagina.locator("[data-total]").innerText()).toBe("$ 800,00");
    await pagina.getByRole("button", { name: "Cobrar", exact: true }).click();
    await pagina.getByRole("heading", { name: "Cobro", level: 2 }).waitFor();
    await pagina.waitForTimeout(700);
    await pagina.getByRole("button", { name: "Cobrar", exact: true }).click();
    await pagina.getByText("Ticket N.º 1").waitFor();
    await ir("/ventas/tickets-del-dia");
    await pagina.getByRole("link", { name: /^Ticket N\.º 1, Cobrado/ }).click();
    await pagina.getByRole("button", { name: "Anular", exact: true }).click();
    const hoja = pagina.getByRole("dialog");
    await hoja.getByRole("textbox", { name: "Motivo" }).fill("Error de carga");
    await hoja.getByRole("button", { name: "Anular y devolver el dinero", exact: true }).click();
    await pagina.locator("[data-motivo-anulado]").waitFor();
    expect(vigilante.tomar()).toEqual([]);
  });

  it("del menú «Ventas» a «Anulaciones»: el ticket anulado en «Por persona», «Por producto» y «Detalle»", async () => {
    await ir("/ventas/tickets-del-dia");
    await abrirAreaDelMenu(pagina, "Ventas");
    await pagina.getByRole("link", { name: "Anulaciones", exact: true }).click();
    await pagina.getByRole("heading", { name: "Por persona", level: 2 }).waitFor();
    expect(new URL(pagina.url()).pathname).toBe("/ventas/anulaciones");
    await pagina.getByText("Muestra quién registró la anulación.", { exact: false }).waitFor();
    // El ticket anulado está en los totales de «Ticket», no en los de «Producto» ni «Cuenta».
    expect(await pagina.getByRole("region", { name: /: (Producto|Cuenta)$/ }).count()).toBe(0);
    const porPersona = pagina.getByRole("region", { name: "Por persona: Ticket" });
    await porPersona.getByRole("cell", { name: "$ 800,00", exact: true }).waitFor();
    const porProducto = pagina.getByRole("region", { name: "Por producto: Ticket" });
    await porProducto.getByRole("cell", { name: "Medialuna", exact: true }).waitFor();
    const detalle = pagina.getByRole("region", { name: "Detalle" });
    for (const celda of ["Ticket", "Ticket N.º 1", "Error de carga", "$ 800,00"]) {
      await detalle.getByRole("cell", { name: celda, exact: true }).waitFor();
    }
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("otro período sin nada lo dice; uno de más de 92 días responde el genérico y deja corregirlo", async () => {
    await pagina.getByLabel("Desde").fill("2026-01-01");
    await pagina.getByLabel("Hasta").fill("2026-01-31");
    await pagina.getByRole("button", { name: "Aplicar filtros", exact: true }).click();
    await pagina.getByText("No hay anulaciones en este período.").waitFor();
    await pagina.getByLabel("Hasta").fill("2026-12-31");
    await pagina.getByRole("button", { name: "Aplicar filtros", exact: true }).click();
    await pagina.getByText("Esta acción no está permitida").waitFor();
    expect(await pagina.getByLabel("Desde").inputValue()).toBe("2026-01-01");
    expect(vigilante.tomar()).toEqual([]);
  });
});
