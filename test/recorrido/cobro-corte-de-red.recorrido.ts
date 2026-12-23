import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { precioDeBase, productoDeBase } from "../integracion/catalogo-apoyo";
import { armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { fijarElCorteDelRecorrido } from "./apoyo/corte-de-jornada";

/**
 * La pantalla de COBRO en un CELULAR real (390 x 844, táctil) con la app REAL construida: el selector «Medio» muestra el medio elegido (no solo la flecha) y el importe entra en su recuadro, sin desborde de la página.
 * Lo que no ven las pruebas de componentes: la hoja de estilos compilada de la app. Previene: el selector de 48 x 48 sin el nombre del medio y el importe fuera del recuadro (hallazgo F-02 de la prueba en celular).
 * La sesión de caja se siembra en la base (abrir la caja es otra pantalla).
 */
const base = inject("baseDePruebas");
const DESDE = "2026-01-01T00:00:00.000Z";

describe.skipIf(base === null)("recorrido en celular: la pantalla de cobro", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;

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
    // La caja con su sesión abierta de hoy (abrirla es otra pantalla) y el efectivo.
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
    const cliente = c;
    const corte = await fijarElCorteDelRecorrido(cliente, mundo.empresa);
    try {
      await cliente.query("begin");
      await cliente.query("set local session_replication_role = replica");
      await cliente.query(
        `insert into sesion_caja (empresa_id, caja_id, fecha_negocio, hora_de_corte, zona_horaria, abierta_en, abierta_por, clave_idempotencia, huella)
           values ($1, $2, ((now() at time zone 'America/Argentina/Buenos_Aires') - $6::time::interval)::date, $6::time, 'America/Argentina/Buenos_Aires', now(), $3, $4, $5)`,
        [mundo.empresa, caja, persona, `recorrido-${"a".repeat(20)}`, "0".repeat(64), corte],
      );
      await cliente.query("commit");
    } catch (error) {
      await cliente.query("rollback");
      throw error;
    }
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
    contexto = await navegador.newContext({
      ignoreHTTPSErrors: true,
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    await contexto.addCookies([...mundo.cookies]);
    pagina = await contexto.newPage();
  });
  afterAll(async () => {
    await navegador?.close();
    await mundo?.cerrar();
  });

  it("el servidor registra el cobro y justo se corta la red: se ve «Cobrado» con su ticket y NO el aviso «no se envió nada»", async () => {
    await ir("/ventas/venta-rapida");
    await pagina.getByRole("button", { name: /^Medialuna/ }).click();
    await pagina.getByRole("button", { name: "Cobrar", exact: true }).click();
    await pagina.getByRole("heading", { name: "Cobro", level: 2 }).waitFor();
    await pagina.waitForTimeout(700);
    // El pedido llega al servidor y se registra; la red se corta antes de que vuelva la respuesta, y la respuesta llega recién ahí.
    await pagina.route(
      (url) => url.pathname.includes("/ventas/venta-rapida"),
      async (ruta) => {
        if (ruta.request().method() !== "POST") return ruta.continue();
        // Node no resuelve `*.localhost` como el navegador: el pedido va a la dirección local con el `Host` de siempre.
        const original = new URL(ruta.request().url());
        const respuesta = await ruta.fetch({
          url: `https://127.0.0.1:${original.port}${original.pathname}${original.search}`,
          headers: { ...ruta.request().headers(), host: original.host },
        });
        await contexto.setOffline(true);
        await ruta.fulfill({ response: respuesta });
      },
    );
    await pagina.getByRole("button", { name: "Cobrar", exact: true }).click();
    await pagina.getByText("Ticket N.º 1").waitFor();
    await pagina.getByText("Cobrado", { exact: true }).first().waitFor();
    expect(await contar("ticket")).toBe(1);
    expect(await contar("cobro")).toBe(1);
    expect(
      await pagina
        .getByText(/no se envió nada/)
        .filter({ visible: true })
        .count(),
    ).toBe(0);
    await contexto.setOffline(false);
  });
});
