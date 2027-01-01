import {
  chromium,
  type Browser,
  type BrowserContext,
  type Page,
  type Request as PedidoDelNavegador,
} from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { precioDeBase, productoDeBase } from "../integracion/catalogo-apoyo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { abrirElMenuLateral } from "./apoyo/menu";
import { fijarElCorteDelRecorrido } from "./apoyo/corte-de-jornada";

/**
 * «Dejar la caja lista sin ayuda» de punta a punta en la app REAL construida, con un navegador real y una base real (PR-CAJ-2, DEC-CAJ-101 y 105). La persona gerente de una empresa nueva:
 *  1. crea dos sucursales POR LA PANTALLA («Centro» y «Terminal»): cada una trae su «Caja 1» y el medio Efectivo, sin tocar la base;
 *  2. encuentra la configuración desde Cuenta (Cajas, Medios de pago y Cuentas de cobro: tres enlaces);
 *  3. abre la caja de Centro y vende en efectivo;
 *  4. crea el medio «Tarjeta de crédito» y la cuenta de cobro «Posnet Centro» POR PANTALLA, y vende con tarjeta eligiendo esa cuenta (la cuenta de Centro no se ofrece al cobrar en Terminal);
 *  5. una sucursal que nació SIN caja (la cargó alguien por la base) no deja la pantalla en blanco: dice qué falta y, al gerente, lo lleva a «Cajas»; al administrador y al operador les dice a quién pedírselo, sin enlace;
 *  6. un operador no ve la configuración en Cuenta; si repite a mano el pedido de alta (la misma petición que mandó el gerente, con su sesión) el SERVIDOR lo rechaza y no se crea nada; y por la pantalla el botón sale apagado;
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
    // La caja se abre por pantalla y se sigue vendiendo con ella en la prueba 4: que la medianoche no la deje «de ayer».
    await fijarElCorteDelRecorrido(mundo.mundo.dueno, mundo.empresa);
    await elegirSucursal("Centro");
    await ir("/caja");
    await pagina.getByText("Caja 1").first().waitFor();
    await pagina.getByRole("button", { name: "Abrir caja" }).first().click();
    await pagina.getByLabel("Fondo inicial").fill("1000");
    await sinViolacionesDeAxe();
    await pagina.getByRole("button", { name: "Abrir caja" }).last().dblclick();
    await pagina.getByText("Abierta", { exact: true }).first().waitFor({ timeout: 30_000 });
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
    await pagina.getByText("Abierta", { exact: true }).first().waitFor({ timeout: 30_000 });
    await ir("/ventas/venta-rapida");
    await pagina.getByRole("button", { name: /^Medialuna/ }).click();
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

  it("6. el administrador ve las tres entradas; el operador no ve ninguna y, aunque repita el pedido a mano, el servidor lo rechaza (nada se crea)", async () => {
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

    // Lo que el servidor hace con un pedido que NO pasa por la pantalla (DEC-CAJ-106): el gerente crea una caja y una cuenta de cobro, se guardan esos dos pedidos tal cual salieron del navegador y se
    // REPITEN con la sesión de quien no tiene permiso (la misma persona con otro rol), como si hubiera pegado la dirección y mandado el formulario a mano. El servidor tiene que rechazarlos.
    // La caja se crea en la sucursal que nació sin ninguna (el plan base admite una por sucursal): el camino de «falta caja» → crearla.
    await conRol("GERENTE");
    await elegirSucursal("Sin caja");
    const guardados: { url: string; headers: Record<string, string>; cuerpo: Buffer }[] = [];
    const alPedir = (pedido: PedidoDelNavegador) => {
      const cabeceras = pedido.headers();
      if (pedido.method() !== "POST" || cabeceras["next-action"] === undefined) return;
      // Las cabeceras propias de la conexión las pone el navegador al repetir el pedido.
      const resto = Object.fromEntries(
        Object.entries(cabeceras).filter(
          ([nombre]) => !["cookie", "host", "content-length"].includes(nombre),
        ),
      );
      guardados.push({
        url: pedido.url(),
        headers: resto,
        cuerpo: pedido.postDataBuffer() ?? Buffer.alloc(0),
      });
    };
    pagina.on("request", alPedir);
    await ir("/caja/cajas/nuevo");
    await pagina.getByLabel("Nombre").fill("Caja 1");
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await pagina.waitForURL(/\/caja\/cajas$/, { timeout: 30_000 });
    await ir("/caja/cuentas-de-cobro/nuevo");
    await pagina.getByLabel("Nombre").fill("Posnet del gerente");
    await pagina.getByLabel("Sucursal").selectOption({ label: "Centro" });
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await pagina.waitForURL(/\/caja\/cuentas-de-cobro$/, { timeout: 30_000 });
    pagina.off("request", alPedir);
    expect(guardados).toHaveLength(2);
    const cajasAntes = await contar("caja");
    const cuentasAntes = await contar("cuenta_de_cobro");
    expect(
      await contar(
        "caja",
        "and sucursal_id = (select id from sucursal where empresa_id = $1 and nombre = 'Sin caja')",
      ),
    ).toBe(1);
    expect(await contar("cuenta_de_cobro", "and nombre = 'Posnet del gerente'")).toBe(1);

    // Se repite desde el propio navegador (misma dirección, mismas cookies de la persona): el nombre `.localhost` solo lo resuelve Chromium.
    const repetir = async (pedido: (typeof guardados)[number]): Promise<string> => {
      await ir("/cuenta");
      const cuerpo = pedido.cuerpo.toString("base64");
      // Una función real con los datos como argumento: nada se arma pegando valores en un texto de código. Corre dentro del navegador (`fetch` y `atob` son suyos).
      return pagina.evaluate(
        (p) =>
          fetch(p.url, {
            method: "POST",
            credentials: "same-origin",
            headers: p.headers,
            body: Uint8Array.from(atob(p.cuerpo), (c) => c.charCodeAt(0)),
          }).then((r) => r.text()),
        { url: pedido.url, headers: pedido.headers, cuerpo },
      );
    };
    for (const rol of ["OPERADOR", "ADMINISTRADOR"] as const) {
      await conRol(rol);
      for (const [indice, pedido] of guardados.entries()) {
        // La caja solo la crea el gerente; la cuenta de cobro, también el administrador (el administrador queda afuera de la caja).
        if (rol === "ADMINISTRADOR" && indice === 1) continue;
        const texto = await repetir(pedido);
        expect(texto, `${rol} repite el pedido ${indice}`).toContain('"codigo":"SIN_PERMISO"');
        expect(texto).not.toContain("REPETID");
      }
    }
    expect(await contar("caja")).toBe(cajasAntes);
    expect(await contar("cuenta_de_cobro")).toBe(cuentasAntes);

    // Y por la pantalla: el formulario se abre por el enlace directo pero el botón sale apagado.
    await conRol("OPERADOR");
    for (const [ruta, nombre] of [
      ["/caja/cajas/nuevo", "Caja 3"],
      ["/caja/cuentas-de-cobro/nuevo", "Posnet del operador"],
    ] as const) {
      await ir(ruta);
      await pagina.getByLabel("Nombre").fill(nombre);
      expect(await pagina.getByRole("button", { name: "Guardar" }).isDisabled()).toBe(true);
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
    await principal().getByText("Salida de dinero").first().waitFor();
    const texto = await principal().innerText();
    expect(texto).not.toMatch(/EGRESO_MANUAL|INGRESO_MANUAL|FONDO_INICIAL|PAGO_A_PROVEEDOR/);
    pantallaLimpia();
  });

  it("8. salir de «Contar» por el menú o con «atrás» cancela el cierre y deja lo contado; recargar lo deja anotado (DEC-CAJ-176)", async () => {
    // Hay cajas abiertas de pruebas anteriores: lo que importa es cuántas quedan «en cierre».
    const enCierre = () => contar("sesion_caja", "and estado = 'EN_CIERRE'");
    const constancias = (accion: string) => contar("auditoria_empresa", `and accion = '${accion}'`);
    const empezarAContar = async () => {
      await pagina.getByRole("button", { name: "Cerrar caja" }).click();
      await pagina.getByRole("heading", { name: "Contar" }).waitFor();
    };
    // El clic va directo al enlace (cuelga del desplegable de su área), como el toque: navega sin recargar la página.
    const irPorElMenu = async (selector: string) => {
      const enlace = (await abrirElMenuLateral(pagina)).locator(selector).first();
      await enlace.waitFor({ state: "attached" });
      await enlace.dispatchEvent("click");
    };
    await ir("/caja");
    const cancelados = await constancias("SESION_CAJA_CIERRE_CANCELADO");

    // Por el menú.
    await empezarAContar();
    await pagina.getByLabel("$ 1.000", { exact: true }).fill("2");
    await irPorElMenu('a[href^="/"]:not([href="/"]):not([href^="/caja"])');
    await pagina.waitForURL((url) => !url.pathname.startsWith("/caja"));
    await pagina.waitForLoadState("networkidle");
    await expect.poll(enCierre, { timeout: 30_000 }).toBe(0);
    expect(await constancias("SESION_CAJA_CIERRE_CANCELADO")).toBe(cancelados + 1);
    expect(new URL(pagina.url()).pathname.endsWith("/caja")).toBe(false);

    // Con «atrás»: hace lo mismo que «Volver».
    await ir("/caja");
    await empezarAContar();
    await pagina.getByLabel("$ 1.000", { exact: true }).fill("3");
    await pagina.goBack();
    await expect.poll(enCierre, { timeout: 30_000 }).toBe(0);
    expect(await constancias("SESION_CAJA_CIERRE_CANCELADO")).toBe(cancelados + 2);
    await pagina.getByRole("button", { name: "Cerrar caja" }).waitFor();

    // Recargar no cancela: lo contado ya quedó anotado, una sola vez.
    await ir("/caja");
    await empezarAContar();
    await pagina.getByLabel("$ 1.000", { exact: true }).fill("4");
    await expect
      .poll(() => constancias("SESION_CAJA_CONTEO_ANOTADO"), { timeout: 30_000 })
      .toBeGreaterThan(0);
    await pagina.reload();
    await pagina.getByRole("heading", { name: "Contar" }).waitFor();
    expect(await enCierre()).toBe(1);
    await pagina.getByRole("button", { name: "Volver" }).click();
    await expect.poll(enCierre, { timeout: 30_000 }).toBe(0);
    pantallaLimpia();
  });

  it("9. conteo ciego: sin lo esperado hasta «Confirmar conteo» (un doble toque deja un solo conteo) y se cierra lo confirmado (DEC-AUD-017)", async () => {
    // Lo enciende el gerente por «Configuración», a la que llega desde Cuenta aunque la empresa no use Reservas. Un doble toque deja un solo cambio.
    await ir("/cuenta");
    await principal().getByRole("link", { name: "Configuración", exact: true }).click();
    await pagina.getByRole("heading", { name: "Arqueo ciego" }).waitFor();
    await sinViolacionesDeAxe();
    // La pantalla junta las opciones de varios módulos (también «Facturar antes de cobrar», de ventas): se mira la del arqueo.
    const arqueo = principal()
      .getByRole("listitem")
      .filter({ has: pagina.getByRole("heading", { name: "Arqueo ciego" }) });
    await arqueo.getByRole("button", { name: "Encender" }).dblclick();
    await arqueo.getByText("Encendido").waitFor({ timeout: 30_000 });
    expect(await contar("interruptor_de_empresa")).toBe(1);
    const declarados = () =>
      contar("auditoria_empresa", "and accion = 'SESION_CAJA_CONTEO_DECLARADO'");
    const cerradas = () => contar("sesion_caja", "and estado = 'CERRADA'");
    const antes = await cerradas();

    await ir("/caja");
    await pagina.getByRole("button", { name: "Cerrar caja" }).first().click();
    await pagina.getByRole("heading", { name: "Contar" }).waitFor();
    expect(await principal().innerText()).not.toMatch(/Esperado|Diferencia/);
    await pagina.getByLabel("$ 1.000", { exact: true }).fill("1");
    for (const contado of await pagina.getByLabel("Contado").all()) await contado.fill("0");
    await sinViolacionesDeAxe();
    // En el celular los botones se corren al aparecer lo esperado: el segundo toque, en el mismo lugar, no puede cancelar el cierre (390 y 360 de ancho).
    for (const [vez, ancho] of [390, 360].entries()) {
      await pagina.setViewportSize({ width: ancho, height: 844 });
      if (vez > 0) await pagina.getByRole("button", { name: "Volver a contar" }).click();
      const confirmar = pagina.getByRole("button", { name: "Confirmar conteo" });
      await confirmar.scrollIntoViewIfNeeded();
      const caja = await confirmar.boundingBox();
      if (caja === null) throw new Error("no se ve «Confirmar conteo»");
      const [x, y] = [caja.x + caja.width / 2, caja.y + caja.height / 2];
      await pagina.mouse.click(x, y);
      await pagina.waitForTimeout(150);
      await pagina.mouse.click(x, y);
      await pagina.getByRole("button", { name: "Volver a contar" }).waitFor({ timeout: 30_000 });
      await pagina.waitForTimeout(700);
      await pagina.mouse.click(x, y);
      await pagina.waitForLoadState("networkidle");
      await pagina.getByText("Esperado").first().waitFor();
      expect(await contar("sesion_caja", "and estado = 'EN_CIERRE'")).toBe(1);
      expect(await declarados()).toBe(vez + 1);
      expect(await cerradas()).toBe(antes);
    }
    await pagina.setViewportSize({ width: 1280, height: 720 });

    // Pasada la espera que descarta el doble toque.
    await pagina.waitForTimeout(700);
    const sinExplicacion = pagina.getByRole("button", { name: "No sé de dónde sale" });
    if (await sinExplicacion.isVisible()) await sinExplicacion.click();
    await pagina.getByRole("button", { name: "Cerrar caja", exact: true }).click();
    await expect.poll(cerradas, { timeout: 30_000 }).toBe(antes + 1);
    pantallaLimpia();
  });
});
