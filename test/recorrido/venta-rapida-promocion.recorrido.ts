import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { precioDeBase, productoDeBase } from "../integracion/catalogo-apoyo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { fijarElCorteDelRecorrido } from "./apoyo/corte-de-jornada";

/**
 * Vender una promoción en el MOSTRADOR de punta a punta (E8-T10, PR-E2b), en la app REAL con un navegador real y una base real: se arma una promoción («Toda la sección Bebidas»), la venta rápida
 * ofrece la sección «Promociones» con la promoción UNA sola vez, la hoja pide el plato, «Agregar» con un doble toque deja UNA línea, el total es el del combo, «Cobrar» en efectivo con un doble toque
 * deja UN solo ticket y UN solo cobro, y el papel del ticket nombra la promoción. Lo que esto prueba y no una unitaria: la lectura única de lo que se puede vender, la cotización y el cobro reales con
 * una línea de promoción, los sellos de lo vendido en la base y que ningún componente rompe en el navegador. La sesión de caja se siembra en la base (abrirla es otra pantalla).
 */
const base = inject("baseDePruebas");
const DESDE = "2026-01-01T00:00:00.000Z";

describe.skipIf(base === null)("recorrido: vender una promoción en el mostrador", () => {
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
      perillas: { conjuntos: { tipo: "INTERRUPTOR", encendida: true } },
      activarModulosEnDesarrollo: true,
    });
    const c = mundo.mundo.dueno;
    const bebidas = (
      await c.query<{ id: string }>(
        "insert into seccion_de_vidriera (empresa_id, nombre, nombre_clave, orden) values ($1, 'Bebidas', 'bebidas', 1) returning id",
        [mundo.empresa],
      )
    ).rows[0]?.id;
    const plato = async (nombre: string, precio: string) => {
      const id = await productoDeBase(c, mundo.empresa, { nombre });
      await c.query("update producto set seccion_de_vidriera_id = $1 where id = $2", [bebidas, id]);
      await precioDeBase(c, { empresa: mundo.empresa, producto: id, precio, desde: DESDE });
    };
    await plato("Gaseosa", "2200.00");
    await plato("Agua", "1800.00");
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
    const corte = await fijarElCorteDelRecorrido(c, mundo.empresa);
    try {
      await c.query("begin");
      await c.query("set local session_replication_role = replica");
      await c.query(
        `insert into sesion_caja (empresa_id, caja_id, fecha_negocio, hora_de_corte, zona_horaria, abierta_en, abierta_por, clave_idempotencia, huella)
         values ($1, $2, ((now() at time zone 'America/Argentina/Buenos_Aires') - $6::time::interval)::date, $6::time, 'America/Argentina/Buenos_Aires', now(), $3, $4, $5)`,
        [mundo.empresa, caja, persona, `recorrido-${"b".repeat(20)}`, "0".repeat(64), corte],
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

  it("se arma la promoción; el mostrador la ofrece UNA vez; la hoja pide el plato; «Agregar» con doble toque deja una sola línea con el total del combo", async () => {
    await ir("/catalogo/promociones/nueva");
    await pagina.getByRole("checkbox", { name: "Bebidas", exact: true }).check();
    await pagina.getByLabel("Nombre", { exact: true }).fill("Menú ejecutivo");
    await pagina.getByLabel("Precio", { exact: true }).fill("11000");
    const guardada = pagina.waitForResponse((x) => x.request().method() === "POST");
    await pagina.getByRole("button", { name: "Guardar versión", exact: true }).click();
    await guardada;
    await pagina.getByRole("status").getByText("Guardado", { exact: true }).waitFor();

    await ir("/ventas/venta-rapida");
    await pagina.getByRole("heading", { name: "Promociones", exact: true }).waitFor();
    expect(await pagina.getByRole("button", { name: /^Menú ejecutivo/ }).count()).toBe(1);
    await pagina.getByRole("button", { name: /^Menú ejecutivo/ }).click();
    const agregar = pagina.getByRole("button", { name: /^Agregar/ });
    expect(await agregar.isDisabled()).toBe(true);
    await pagina.getByRole("radio", { name: "Gaseosa", exact: true }).check();
    expect(await agregar.isEnabled()).toBe(true);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await agregar.dblclick();
    await pagina.getByText("1 Menú ejecutivo").waitFor();
    expect(await pagina.getByText("1 Menú ejecutivo").count()).toBe(1);
    await expect.poll(() => pagina.locator("[data-total]").innerText()).toBe("$ 11.000,00");
    expect(vigilante.tomar()).toEqual([]);
  });

  it("«Cobrar» en efectivo con doble toque deja UN ticket y UN cobro; lo vendido queda sellado y el papel nombra la promoción", async () => {
    await pagina.getByRole("button", { name: "Cobrar", exact: true }).click();
    await pagina.getByRole("heading", { name: "Cobro", level: 2 }).waitFor();
    expect(await pagina.locator("[data-total-del-cobro]").innerText()).toBe("$ 11.000,00");
    await pagina.getByRole("textbox", { name: "Importe" }).fill("11000");
    await pagina.getByText("Cobro completo").waitFor();
    // Pasada la espera de apertura del cobro (500 ms), el doble toque en «Cobrar» manda UN solo cobro.
    await pagina.waitForTimeout(700);
    await pagina.getByRole("button", { name: "Cobrar", exact: true }).dblclick();
    await pagina.getByText("Ticket N.º 1").waitFor();
    expect(await contar("ticket")).toBe(1);
    expect(await contar("cobro")).toBe(1);
    expect(await contar("linea_cuenta")).toBe(1);
    // Los sellos de lo que se vendió: una unidad por lugar, con el plato que se eligió.
    expect(await contar("linea_cuenta_conjunto")).toBe(1);
    expect(await contar("linea_cuenta_componente")).toBe(1);
    const cobro = await consulta<{ importe: string }>(
      "select m.importe::text as importe from cobro c join movimiento_caja m on m.id = c.movimiento_id and m.empresa_id = c.empresa_id where c.empresa_id = $1",
      [mundo.empresa],
    );
    expect(cobro[0]?.importe).toBe("11000.00");

    await pagina.getByRole("button", { name: "Imprimir ticket", exact: true }).click();
    await pagina.getByRole("heading", { name: "Ticket del cliente" }).waitFor();
    const papel = (await pagina.locator("[data-linea-del-papel]").allInnerTexts()).join("\n");
    expect(papel).toContain("Menú ejecutivo");
    expect(papel).toMatch(/Total\s+11\.000,00/);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });
});
