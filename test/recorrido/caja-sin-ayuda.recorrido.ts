import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { precioDeBase, productoDeBase } from "../integracion/catalogo-apoyo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «Dejar la caja lista sin ayuda» de punta a punta en la app REAL construida, con un navegador real y una base real (PR-CAJ-2, DEC-CAJ-101 y 105). La persona gerente de una empresa nueva:
 *  1. crea dos sucursales POR LA PANTALLA («Centro» y «Terminal»): cada una trae su «Caja 1» y el medio Efectivo, sin tocar la base;
 *     (con varias sucursales y ninguna elegida, la caja dice «Elegí una sucursal»);
 *  2. encuentra la configuración desde Cuenta (Cajas, Medios de pago y Cuentas de cobro: tres enlaces);
 *  3. abre la caja de Centro y vende en efectivo;
 *  4. crea el medio «Tarjeta de crédito» y la cuenta de cobro «Posnet Centro» POR PANTALLA, y vende con tarjeta eligiendo esa cuenta (la cuenta de Centro no se ofrece al cobrar en Terminal);
 *  5. una sucursal que nació SIN caja (la cargó alguien por la base) no deja la pantalla en blanco: dice qué falta y, al gerente, lo lleva a «Cajas»; al administrador y al operador les dice a quién pedírselo, sin enlace;
 *  6. un operador no ve la configuración en Cuenta y, por el enlace directo, el alta le sale apagada y no se crea nada (el rechazo del servidor lo prueban las pruebas de integración citadas abajo);
 *  7. el egreso de una salida de dinero se muestra con su nombre, no con la clase interna.
 * Lo ÚNICO que se siembra por la base es el producto «Medialuna» (el catálogo no es parte de la caja), la sucursal «Casa central» del mundo de pruebas y la sucursal sin caja del punto 5. Lo que esta prueba ve y las de
 * componentes y las de integración no: las acciones de servidor en el navegador, los enlaces armados por el servidor según el permiso y que la app compilada no rompa en ninguna de estas pantallas.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido: la caja lista sin ayuda", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;

  const consulta = async <T extends Record<string, unknown>>(texto: string, p: unknown[] = []) =>
    (await mundo.mundo.dueno.query<T>(texto, p)).rows;
  const contar = async (tabla: string, donde = "") =>
    Number(
      (
        await consulta<{ n: string }>(
          `select count(*)::text as n from ${tabla} where empresa_id = $1 ${donde}`,
          [mundo.empresa],
        )
      )[0]?.n,
    );
  const ir = async (ruta: string) => {
    const respuesta = await pagina.goto(`${mundo.url}${ruta}`);
    await pagina.waitForLoadState("networkidle");
    return respuesta;
  };
  const sinViolacionesDeAxe = async () => expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
  const pantallaLimpia = () => expect(vigilante.tomar()).toEqual([]);
  const principal = () => pagina.locator("main, #contenido").first();
  const enlacesDe = async (): Promise<string[]> => {
    const enlaces = await pagina.locator("main a[href], #contenido a[href]").all();
    return Promise.all(
      enlaces.map(
        async (a) =>
          `${((await a.textContent()) ?? "").trim()}→${(await a.getAttribute("href")) ?? ""}`,
      ),
    );
  };
  const elegirSucursal = async (nombre: string) => {
    await ir("/sucursal");
    await pagina.getByLabel("Sucursal").selectOption({ label: nombre });
    await pagina.getByRole("button", { name: "Continuar" }).click();
    // Elegida la sucursal, la persona vuelve al inicio y la barra dice cuál es.
    await pagina.waitForURL((url) => url.pathname === "/", { timeout: 30_000 });
    await pagina.getByText(nombre, { exact: true }).first().waitFor();
    await pagina.waitForLoadState("networkidle");
  };
  /** Un rol distinto para la misma persona: un disparador impide cambiarlo fuera de un traspaso de gerencia, acá lo hace el dueño de la base sin disparadores y solo en esta transacción. */
  const conRol = async (rol: "GERENTE" | "ADMINISTRADOR" | "OPERADOR") => {
    const c = mundo.mundo.dueno;
    await c.query("begin");
    try {
      await c.query("set local session_replication_role = replica");
      await c.query("update membresia set rol = $2 where empresa_id = $1", [mundo.empresa, rol]);
      await c.query("commit");
    } catch (error) {
      await c.query("rollback");
      throw error;
    }
  };
  const cobrarUnaMedialuna = async (medio: string, cuenta: string | null) => {
    await ir("/ventas/venta-rapida");
    await pagina.getByRole("button", { name: /^Medialuna/ }).click();
    await pagina.getByRole("button", { name: "Agregar" }).click();
    await expect.poll(() => pagina.locator("[data-total]").innerText()).toBe("$ 800,00");
    await pagina.getByRole("button", { name: "Cobrar", exact: true }).click();
    await pagina.getByRole("heading", { name: "Cobro", level: 2 }).waitFor();
    await pagina.getByRole("combobox", { name: "Medio" }).selectOption({ label: medio });
    if (cuenta !== null) {
      await pagina
        .getByRole("combobox", { name: "Cuenta de cobro" })
        .selectOption({ label: cuenta });
    }
    // Pasada la espera de apertura del cobro (500 ms), el doble toque en «Cobrar» manda UN solo cobro.
    await pagina.waitForTimeout(700);
    await pagina.getByRole("button", { name: "Cobrar", exact: true }).dblclick();
    await pagina
      .getByText(/Ticket N\.º \d+/)
      .first()
      .waitFor({ timeout: 30_000 });
  };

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
      desde: "2026-01-01T00:00:00.000Z",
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

  it("1. dos sucursales por pantalla: cada una trae su «Caja 1» y el medio Efectivo, sin tocar la base", async () => {
    for (const nombre of ["Centro", "Terminal"]) {
      await ir("/cuenta/sucursales/nueva");
      await pagina.getByLabel("Nombre").fill(nombre);
      await pagina.getByRole("button", { name: "Guardar" }).click();
      await pagina.waitForURL(/\/cuenta\/sucursales$/, { timeout: 30_000 });
      await pagina.waitForLoadState("networkidle");
    }
    const cajas = await consulta<{ nombre: string; sucursal: string }>(
      "select c.nombre, s.nombre as sucursal from caja c join sucursal s on s.id = c.sucursal_id where c.empresa_id = $1 and s.nombre in ('Centro', 'Terminal') order by s.nombre",
      [mundo.empresa],
    );
    expect(cajas).toEqual([
      { nombre: "Caja 1", sucursal: "Centro" },
      { nombre: "Caja 1", sucursal: "Terminal" },
    ]);
    expect(await contar("medio_de_pago", "and tipo = 'EFECTIVO'")).toBe(1);

    // Con varias sucursales y ninguna elegida, la caja dice qué falta («Elegí una sucursal») y no el genérico.
    await ir("/caja");
    await principal().getByText("Elegí una sucursal").waitFor();
    expect(await principal().innerText()).not.toContain("Esta acción no está permitida");
    pantallaLimpia();
  });

  it("2. la configuración se encuentra desde Cuenta: Cajas, Medios de pago y Cuentas de cobro, en ese orden", async () => {
    await ir("/cuenta");
    await pagina.getByRole("link", { name: "Cajas", exact: true }).waitFor();
    const enlaces = (await enlacesDe()).filter((e) => e.includes("→/caja/"));
    expect(enlaces).toEqual([
      "Cajas→/caja/cajas",
      "Medios de pago→/caja/medios-de-pago",
      "Cuentas de cobro→/caja/cuentas-de-cobro",
    ]);
    await sinViolacionesDeAxe();
    await pagina.getByRole("link", { name: "Cuentas de cobro" }).click();
    await pagina.waitForURL(/\/caja\/cuentas-de-cobro$/);
    await pagina.getByRole("link", { name: "Agregar cuenta" }).waitFor();
    pantallaLimpia();
  });

  it("3. abrir la caja de Centro y vender en efectivo", async () => {
    await elegirSucursal("Centro");
    await ir("/caja");
    await pagina.getByText("Caja 1").first().waitFor();
    await pagina.getByRole("button", { name: "Abrir caja" }).first().click();
    await pagina.getByLabel("Fondo inicial").fill("1000");
    await sinViolacionesDeAxe();
    await pagina.getByRole("button", { name: "Abrir caja" }).last().dblclick();
    await pagina.getByText("Abierta").first().waitFor({ timeout: 30_000 });
    expect(await contar("sesion_caja")).toBe(1);

    await cobrarUnaMedialuna("Efectivo", null);
    expect(await contar("cobro")).toBe(1);
    pantallaLimpia();
  });

  it("4. el medio de tarjeta y la cuenta de cobro por pantalla; se vende con tarjeta con esa cuenta y la de Centro no se ofrece en Terminal", async () => {
    await ir("/caja/medios-de-pago/nuevo");
    await pagina.getByLabel("Tipo").selectOption({ label: "Tarjeta de crédito" });
    await pagina.getByRole("button", { name: "Guardar" }).dblclick();
    await pagina.waitForURL(/\/caja\/medios-de-pago$/, { timeout: 30_000 });
    expect(await contar("medio_de_pago", "and tipo = 'TARJETA_CREDITO'")).toBe(1);

    await ir("/caja/cuentas-de-cobro/nuevo");
    await pagina.getByLabel("Nombre").fill("Posnet Centro");
    await pagina.getByLabel("Sucursal").selectOption({ label: "Centro" });
    await pagina.getByRole("button", { name: "Guardar" }).dblclick();
    await pagina.waitForURL(/\/caja\/cuentas-de-cobro$/, { timeout: 30_000 });
    // Doble toque en «Guardar»: una sola cuenta.
    expect(await contar("cuenta_de_cobro", "and nombre = 'Posnet Centro'")).toBe(1);

    await cobrarUnaMedialuna("Tarjeta de crédito", "Posnet Centro");
    const conCuenta = await consulta<{ nombre: string }>(
      "select cu.nombre from cobro co join movimiento_caja m on m.id = co.movimiento_id and m.empresa_id = co.empresa_id join cuenta_de_cobro cu on cu.id = m.cuenta_de_cobro_id and cu.empresa_id = m.empresa_id where co.empresa_id = $1",
      [mundo.empresa],
    );
    expect(conCuenta).toEqual([{ nombre: "Posnet Centro" }]);

    // En Terminal la cuenta de Centro no se ofrece: el cobro con tarjeta ni siquiera muestra el campo.
    await elegirSucursal("Terminal");
    await ir("/caja");
    await pagina.getByRole("button", { name: "Abrir caja" }).first().click();
    await pagina.getByLabel("Fondo inicial").fill("500");
    await pagina.getByRole("button", { name: "Abrir caja" }).last().click();
    await pagina.getByText("Abierta").first().waitFor({ timeout: 30_000 });
    await ir("/ventas/venta-rapida");
    await pagina.getByRole("button", { name: /^Medialuna/ }).click();
    await pagina.getByRole("button", { name: "Agregar" }).click();
    await pagina.getByRole("button", { name: "Cobrar", exact: true }).click();
    await pagina.getByRole("heading", { name: "Cobro", level: 2 }).waitFor();
    await pagina
      .getByRole("combobox", { name: "Medio" })
      .selectOption({ label: "Tarjeta de crédito" });
    expect(await pagina.getByRole("combobox", { name: "Cuenta de cobro" }).count()).toBe(0);
    expect(await pagina.getByText("Posnet Centro").count()).toBe(0);
    pantallaLimpia();
  });

  it("5. una sucursal sin caja no deja la pantalla en blanco: dice qué falta y, a quien puede crearla, lo lleva a «Cajas»", async () => {
    await consulta("insert into sucursal (empresa_id, nombre) values ($1, 'Sin caja')", [
      mundo.empresa,
    ]);
    await elegirSucursal("Sin caja");

    await ir("/caja");
    await pagina.getByText("Todavía no hay una caja en esta sucursal.").waitFor();
    await sinViolacionesDeAxe();
    const gerente = await enlacesDe();
    expect(gerente).toContain("Cajas→/caja/cajas");
    expect(await principal().innerText()).not.toContain("Pedile a quien administra");

    // Lo que se ve en la pantalla de salida de dinero («Abrir caja») ya no cae en una pantalla vacía.
    await ir("/caja/salida-de-dinero");
    await pagina.getByRole("link", { name: "Abrir caja" }).click();
    await pagina.waitForURL(/\/caja$/);
    await pagina.getByText("Todavía no hay una caja en esta sucursal.").waitFor();

    await conRol("ADMINISTRADOR");
    await ir("/caja");
    await pagina.getByText("Pedile a quien administra que la cree.", { exact: false }).waitFor();
    expect((await enlacesDe()).filter((e) => e.includes("/caja/cajas"))).toEqual([]);
    await sinViolacionesDeAxe();
    pantallaLimpia();
  });

  it("6. el administrador ve las tres entradas; el operador no ve ninguna y, por el enlace directo, no puede enviar el alta (nada se crea)", async () => {
    await conRol("ADMINISTRADOR");
    await ir("/cuenta");
    await pagina.getByRole("link", { name: "Cajas", exact: true }).waitFor();
    expect((await enlacesDe()).filter((e) => e.includes("→/caja/"))).toHaveLength(3);

    const persona = (
      await consulta<{ persona_id: string }>(
        "select persona_id from membresia where empresa_id = $1",
        [mundo.empresa],
      )
    )[0]?.persona_id;
    const centro = (
      await consulta<{ id: string }>(
        "select id from sucursal where empresa_id = $1 and nombre = 'Centro'",
        [mundo.empresa],
      )
    )[0]?.id;
    await consulta(
      "insert into asignacion_sucursal (empresa_id, persona_id, sucursal_id, activa) values ($1, $2, $3, true)",
      [mundo.empresa, persona, centro],
    );
    await conRol("OPERADOR");
    await ir("/cuenta");
    await pagina.getByRole("button", { name: "Cerrar sesión" }).waitFor();
    expect((await enlacesDe()).filter((e) => e.includes("→/caja/"))).toEqual([]);

    const cajasAntes = await contar("caja");
    const cuentasAntes = await contar("cuenta_de_cobro");
    for (const [ruta, nombre] of [
      ["/caja/cajas/nuevo", "Caja 2"],
      ["/caja/cuentas-de-cobro/nuevo", "Posnet del operador"],
    ] as const) {
      await ir(ruta);
      await pagina.getByLabel("Nombre").fill(nombre);
      const guardar = pagina.getByRole("button", { name: "Guardar" });
      // El formulario se abre por el enlace directo, pero el botón sale apagado: no hay forma de enviarlo desde la pantalla. Que el SERVIDOR rechace al operador aunque llegue el pedido lo prueban
      // `test/integracion/cuentas-y-cajas-web.test.ts` («quien solo opera no agrega ni desactiva», SIN_PERMISO) y `caja-configuracion-casos-de-uso.test.ts` (el rol decide cada caso).
      expect(await guardar.isDisabled()).toBe(true);
      expect(await pagina.getByLabel("Nombre").inputValue()).toBe(nombre);
    }
    expect(await contar("caja")).toBe(cajasAntes);
    expect(await contar("cuenta_de_cobro")).toBe(cuentasAntes);
    pantallaLimpia();
  });

  it("7. una salida de dinero se ve en la caja como «Salida de dinero», nunca como su clase interna", async () => {
    await conRol("GERENTE");
    await elegirSucursal("Centro");
    await ir("/caja/salida-de-dinero");
    await pagina.getByLabel("Categoría").selectOption({ label: "Retiro del dueño" });
    await pagina.getByLabel("Importe").fill("100");
    await pagina.getByLabel("Motivo").fill("Retiro de prueba");
    await pagina.getByRole("button", { name: "Registrar salida" }).dblclick();
    await pagina.getByText("Salida registrada").waitFor({ timeout: 30_000 });

    await ir("/caja");
    await pagina.getByText("Salida de dinero").first().waitFor();
    const texto = await principal().innerText();
    expect(texto).not.toMatch(/EGRESO_MANUAL|INGRESO_MANUAL|FONDO_INICIAL|PAGO_A_PROVEEDOR/);
    pantallaLimpia();
  });
});
