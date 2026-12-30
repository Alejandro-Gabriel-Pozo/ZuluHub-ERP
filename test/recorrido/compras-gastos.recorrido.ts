import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { proveedorDeBase } from "../integracion/compras-apoyo";
import { rubroDeBase } from "../integracion/compras-gastos-apoyo";
import { crearAsignacionDeBase } from "../integracion/fixtures-identidad";
import { hoyEnArgentina } from "../../src/primitivas/tiempo/fecha-civil-hasta-hoy";
import { numeroUnico } from "../integracion/unicos";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { abrirAreaDelMenu } from "./apoyo/menu";

/**
 * «GASTOS» (Compras GS-2) de punta a punta en la app REAL con un navegador real y un Postgres real, con la persona como GERENTE: se llega desde el menú de Compras («Gastos»); la lista nace vacía con «Nuevo gasto»;
 * se carga una factura C de $ 5.000 del rubro «Electricidad» repartida 60 % Casa central y 40 % Norte y «Guardar» con un doble clic real deja UN gasto, UNA auditoría y UN cargo en el libro (3.000 y 2.000 por
 * sucursal); abre la ficha («A pagar», con lo que carga cada sucursal) y aparece en la lista; porcentajes que suman 99 no se guardan y dicen por qué; el operador no ve «Gastos» ni abre la lista. Lo que no ven las
 * pruebas de componentes: las acciones de servidor reales, las páginas con sus acciones ligadas, el rol que sale de la base, el alcance de sucursales y que ningún componente rompa en el navegador.
 */
const base = inject("baseDePruebas");
const SIN_PERMISO = "No tenés permiso para hacer esto.";
const GENERICO = "Esta acción no está permitida";

describe.skipIf(base === null)("recorrido de «Gastos»", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let persona = "";
  let sucursal = "";
  let proveedor = "";

  const ir = async (ruta: string, p: Page = pagina) => {
    await p.goto(`${mundo.url}${ruta}`);
    await p.waitForLoadState("networkidle");
  };
  const sinViolacionesDeAxe = async () => expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
  const contar = async (consulta: string, parametros: unknown[]) =>
    Number((await mundo.mundo.dueno.query<{ n: string }>(consulta, parametros)).rows[0]?.n);
  const gastos = () =>
    contar(
      "select count(*)::text as n from comprobante_de_proveedor where empresa_id = $1 and naturaleza = 'GASTO'",
      [mundo.empresa],
    );
  const auditorias = (accion: string) =>
    contar(
      "select count(*)::text as n from auditoria_empresa where empresa_id = $1 and accion = $2",
      [mundo.empresa, accion],
    );
  const cargos = () =>
    contar(
      "select count(*)::text as n from asiento_de_saldo where empresa_id = $1 and clase = 'CARGO_DE_FACTURA_DE_COMPRA' and anula_a is null",
      [mundo.empresa],
    );
  const conRol = async (rol: "OPERADOR" | "GERENTE") => {
    const c = mundo.mundo.dueno;
    await c.query("begin");
    try {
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

  /** Carga el gasto de la prueba del dueño (con una factura C: no discrimina IVA y no necesita la condición de la empresa) con los porcentajes pedidos. */
  async function cargarElGasto(centro: string, norte: string) {
    await ir("/compras/gastos/nuevo");
    await pagina.getByRole("combobox", { name: "Proveedor" }).pressSequentially("Luz del Norte");
    await pagina.getByRole("option", { name: /Luz del Norte/ }).click();
    await pagina.getByLabel("Tipo").selectOption("FACTURA_C");
    await pagina.getByLabel("Punto de venta").selectOption("5");
    await pagina.getByLabel("Número").fill(String(numeroUnico()));
    await pagina.getByLabel("Fecha de la factura").fill("2026-10-15");
    // El CUIT lo pide solo la primera vez: después queda en la ficha del proveedor.
    const cuit = pagina.getByLabel("CUIT");
    if ((await cuit.count()) > 0) await cuit.fill("20-12345678-6");
    await pagina.getByLabel("Rubro 1", { exact: true }).selectOption({ label: "Electricidad" });
    await pagina.getByLabel("Neto de la línea").pressSequentially("5000");
    await pagina.getByLabel("Total según la factura").pressSequentially("5000");
    await pagina.getByLabel("Casa central").pressSequentially(centro);
    await pagina.getByLabel("Norte", { exact: true }).pressSequentially(norte);
    await pagina.getByRole("button", { name: "Guardar", exact: true }).dblclick();
  }

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "clientes", "compras", "caja", "stock"],
      activarModulosEnDesarrollo: true,
    });
    const c = mundo.mundo.dueno;
    sucursal = (
      await c.query<{ id: string }>("select id from sucursal where empresa_id = $1 limit 1", [
        mundo.empresa,
      ])
    ).rows[0]?.id as string;
    persona = (
      await c.query<{ persona_id: string }>(
        "select persona_id from membresia where empresa_id = $1 limit 1",
        [mundo.empresa],
      )
    ).rows[0]?.persona_id as string;
    await c.query("insert into sucursal (empresa_id, nombre) values ($1, 'Norte')", [
      mundo.empresa,
    ]);
    proveedor = await proveedorDeBase(c, { empresa: mundo.empresa, persona }, "Luz del Norte");
    // La ficha del proveedor con su punto de venta (una factura tiene que ir por un punto de venta declarado).
    await c.query(
      "insert into ficha_de_compra_del_proveedor (empresa_id, parte_id) values ($1, $2)",
      [mundo.empresa, proveedor],
    );
    await c.query(
      "insert into punto_de_venta_de_la_ficha (empresa_id, parte_id, numero) values ($1, $2, 5)",
      [mundo.empresa, proveedor],
    );
    await rubroDeBase(c, { empresa: mundo.empresa, persona }, "Electricidad");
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

  it("se llega desde el menú de Compras; la lista nace vacía con «Nuevo gasto» y lleva a la pantalla de alta", async () => {
    await ir("/compras");
    await abrirAreaDelMenu(pagina, "Compras");
    const entrada = pagina
      .getByRole("navigation", { name: "Navegación principal" })
      .getByRole("link", { name: "Gastos", exact: true });
    await entrada.waitFor();
    expect(await entrada.getAttribute("href")).toBe("/compras/gastos");
    await entrada.click();
    await pagina.waitForURL("**/compras/gastos");
    await pagina.getByText("Sin resultados").waitFor();
    await pagina.getByRole("link", { name: "Nuevo gasto" }).click();
    await pagina.waitForURL("**/compras/gastos/nuevo");
    await pagina.getByLabel("Casa central").waitFor();
    expect(await gastos()).toBe(0);
    await sinViolacionesDeAxe();
  });

  it("el formulario vacío no se corre de costado a 360 px, ni con letra de 24 px a 390", async () => {
    try {
      for (const [ancho, letra] of [
        [360, ""],
        [390, "24px"],
      ] as const) {
        await pagina.setViewportSize({ width: ancho, height: 800 });
        await ir("/compras/gastos/nuevo");
        await pagina.evaluate(`document.documentElement.style.fontSize = "${letra}"`);
        expect(await pagina.evaluate<number>("document.documentElement.scrollWidth")).toBe(ancho);
      }
      // Con letra de 24 px a 360 un número de factura de 8 cifras se ve entero.
      await pagina.setViewportSize({ width: 360, height: 800 });
      await ir("/compras/gastos/nuevo");
      await pagina.evaluate(`document.documentElement.style.fontSize = "24px"`);
      const numero = pagina.getByLabel("Número");
      await numero.fill("88888888");
      const sobra = await numero.evaluate((e) => {
        const campo = e as unknown as { scrollWidth: number; clientWidth: number };
        return campo.scrollWidth - campo.clientWidth;
      });
      expect(sobra).toBeLessThanOrEqual(0);
    } finally {
      await pagina.setViewportSize({ width: 1280, height: 720 });
    }
  });

  it("«Guardar» con un doble clic real deja UN gasto, UNA auditoría y UN cargo con 3.000 y 2.000 por sucursal; abre la ficha «A pagar» y aparece en la lista", async () => {
    await cargarElGasto("60", "40");
    await pagina.waitForURL(/\/compras\/gastos\/[0-9a-f-]{36}$/);
    await pagina.getByText("A pagar").waitFor();
    await pagina
      .getByText("Casa central · 60 %")
      .first()
      .waitFor()
      .catch(() => undefined);
    const cuerpo = await pagina.locator("body").innerText();
    expect(cuerpo).toContain("Luz del Norte");
    expect(cuerpo).toContain("Electricidad");
    expect(cuerpo).toMatch(/Casa central · 60 % · \$\s?3\.000,00/);
    expect(cuerpo).toMatch(/Norte · 40 % · \$\s?2\.000,00/);
    expect(await gastos()).toBe(1);
    expect(await auditorias("GASTO_REGISTRADO")).toBe(1);
    expect(await cargos()).toBe(1);
    const repartido = await mundo.mundo.dueno.query<{ importe: string }>(
      `select d.importe::text as importe from distribucion_de_asiento d join asiento_de_saldo a on a.id = d.asiento_id and a.empresa_id = d.empresa_id
       where a.empresa_id = $1 and a.clase = 'CARGO_DE_FACTURA_DE_COMPRA' order by d.importe desc`,
      [mundo.empresa],
    );
    expect(repartido.rows.map((r) => r.importe)).toEqual(["3000.00", "2000.00"]);
    await sinViolacionesDeAxe();
    await ir("/compras/gastos");
    // La factura es de octubre: el «Período» viene precargado con el mes actual (PERIODO-1), el de hoy en Argentina.
    const hoy = hoyEnArgentina(new Date());
    if (!hoy.ok) throw new Error("no se pudo calcular el hoy de Argentina");
    const mesActual = `${hoy.valor.slice(5, 7)}/${hoy.valor.slice(0, 4)}`;
    const fila = pagina.getByRole("link", {
      name: new RegExp(
        `Factura C 00005-\\d{8} · Luz del Norte, A pagar · Electricidad · ${mesActual}`,
      ),
    });
    await fila.waitFor();
    expect(await fila.getAttribute("href")).toMatch(/^\/compras\/gastos\/[0-9a-f-]{36}$/);
  });

  it("porcentajes que suman 99: no se guarda y dice por qué; no queda nada de más", async () => {
    await cargarElGasto("60", "39");
    await pagina.getByText("Los porcentajes tienen que sumar 100").waitFor();
    expect(await gastos()).toBe(1);
    expect(await auditorias("GASTO_REGISTRADO")).toBe(1);
    expect(await cargos()).toBe(1);
  });

  it("«Ajustar imputación» (GS-3): desde la ficha, sin motivo no se deja, con porcentajes que suman 99 dice por qué, y con un doble clic real deja UN ajuste y UNA auditoría; el cargo y la deuda por sucursal no cambian y el historial muestra la original y el ajuste", async () => {
    await ir("/compras/gastos");
    await pagina.getByRole("link", { name: /Factura C 00005-\d{8} · Luz del Norte/ }).click();
    await pagina.waitForURL(/\/compras\/gastos\/[0-9a-f-]{36}$/);
    await pagina.getByRole("link", { name: "Ajustar imputación" }).click();
    await pagina.waitForURL(/\/compras\/gastos\/[0-9a-f-]{36}\/ajustar$/);
    await pagina
      .getByText(
        "El ajuste no cambia el cargo, el IVA ni lo que se le debe al proveedor por sucursal",
      )
      .waitFor();
    await sinViolacionesDeAxe();
    const guardar = pagina.getByRole("button", { name: "Guardar", exact: true });
    // Sin motivo no se deja guardar.
    await pagina.getByLabel("Casa central").fill("30");
    await pagina.getByLabel("Norte", { exact: true }).fill("70");
    expect(await guardar.isDisabled()).toBe(true);
    // Que no suma 100 lo dice el servidor.
    await pagina.getByLabel("Motivo del ajuste").fill("El medidor es compartido");
    await pagina.getByLabel("Norte", { exact: true }).fill("69");
    await guardar.click();
    await pagina.getByText("Los porcentajes tienen que sumar 100").waitFor();
    expect(
      await contar("select count(*)::text as n from ajuste_de_imputacion where empresa_id = $1", [
        mundo.empresa,
      ]),
    ).toBe(0);
    // Con 30/70 se guarda, con un doble clic real, UNA vez.
    await pagina.getByLabel("Norte", { exact: true }).fill("70");
    await guardar.dblclick();
    await pagina.waitForURL(/\/compras\/gastos\/[0-9a-f-]{36}$/);
    await pagina.getByText("Historial de imputación").first().waitFor();
    const cuerpo = await pagina.locator("body").innerText();
    expect(cuerpo).toMatch(/Casa central · 30 % · \$\s?1\.500,00/);
    expect(cuerpo).toMatch(/Norte · 70 % · \$\s?3\.500,00/);
    expect(cuerpo).toContain("El medidor es compartido");
    expect(cuerpo).toMatch(/Casa central · 60 %/);
    expect(
      await contar("select count(*)::text as n from ajuste_de_imputacion where empresa_id = $1", [
        mundo.empresa,
      ]),
    ).toBe(1);
    expect(await auditorias("GASTO_IMPUTACION_AJUSTADA")).toBe(1);
    // El cargo y su distribución siguen como estaban (3.000 y 2.000 de la imputación original: la deuda por sucursal no cambia).
    expect(await cargos()).toBe(1);
    const deuda = await mundo.mundo.dueno.query<{ importe: string }>(
      `select d.importe::text as importe from distribucion_de_asiento d join asiento_de_saldo a on a.id = d.asiento_id and a.empresa_id = d.empresa_id
       where a.empresa_id = $1 and a.clase = 'CARGO_DE_FACTURA_DE_COMPRA' order by d.importe desc`,
      [mundo.empresa],
    );
    expect(deuda.rows.map((r) => r.importe)).toEqual(["3000.00", "2000.00"]);
    await sinViolacionesDeAxe();
  });

  it("«Anular» (GS-3): la hoja pide el motivo, deja el gasto «Anulado» con su motivo y el cargo espejado; después no ofrece ninguna acción y la pantalla de ajustar sale cerrada", async () => {
    await ir("/compras/gastos");
    await pagina.getByRole("link", { name: /Factura C 00005-\d{8} · Luz del Norte/ }).click();
    await pagina.waitForURL(/\/compras\/gastos\/[0-9a-f-]{36}$/);
    const idDelGasto = pagina.url().split("/").at(-1) ?? "";
    await pagina.getByRole("button", { name: "Anular", exact: true }).click();
    const confirmar = pagina
      .getByRole("dialog")
      .getByRole("button", { name: "Anular", exact: true });
    expect(await confirmar.isDisabled()).toBe(true);
    await pagina.getByRole("dialog").getByLabel("Motivo").fill("Se cargó mal");
    await confirmar.dblclick();
    await pagina.getByText("Anulado", { exact: true }).waitFor();
    await pagina.getByText("Se cargó mal").waitFor();
    expect(await auditorias("GASTO_ANULADO")).toBe(1);
    expect(
      await contar(
        "select count(*)::text as n from asiento_de_saldo where empresa_id = $1 and origen_id = $2",
        [mundo.empresa, idDelGasto],
      ),
    ).toBe(2);
    expect(await pagina.getByRole("button", { name: "Anular", exact: true }).count()).toBe(0);
    expect(await pagina.getByRole("link", { name: "Ajustar imputación" }).count()).toBe(0);
    await ir(`/compras/gastos/${idDelGasto}/ajustar`);
    await pagina.getByText(GENERICO).waitFor();
    await ir("/compras/gastos");
    await pagina.getByRole("link", { name: /Anulado · Electricidad/ }).waitFor();
    expect(vigilante.tomar()).toEqual([]);
  });

  it("un gasto en dólares con otro «Período del gasto»: avisa, y un doble clic real deja UNO con la cotización y el período anotados", async () => {
    const antes = await gastos();
    await ir("/compras/gastos/nuevo");
    await pagina.getByRole("combobox", { name: "Proveedor" }).pressSequentially("Luz del Norte");
    await pagina.getByRole("option", { name: /Luz del Norte/ }).click();
    await pagina.getByLabel("Tipo").selectOption("FACTURA_C");
    await pagina.getByLabel("Punto de venta").selectOption("5");
    await pagina.getByLabel("Número").fill(String(numeroUnico()));
    await pagina.getByLabel("Fecha de la factura").fill("2026-10-15");
    await pagina.getByLabel("Rubro 1", { exact: true }).selectOption({ label: "Electricidad" });
    await pagina.getByLabel("Neto de la línea").pressSequentially("7000");
    await pagina.getByLabel("Total según la factura").pressSequentially("7000");
    await pagina.getByLabel("Total en dólares").pressSequentially("5");
    await pagina.getByLabel("Cotización").pressSequentially("1400");
    await pagina.getByLabel("Período del gasto").fill("2026-08-01");
    await pagina.getByText("El período del gasto no es el del comprobante.").waitFor();
    await pagina.getByLabel("Casa central").pressSequentially("100");
    await sinViolacionesDeAxe();
    await pagina.getByRole("button", { name: "Guardar", exact: true }).dblclick();
    await pagina.waitForURL(/\/compras\/gastos\/[0-9a-f-]{36}$/);
    expect(await gastos()).toBe(antes + 1);
    expect(
      await contar(
        "select count(*) as n from comprobante_de_proveedor where empresa_id = $1 and moneda_original = 'USD' and total_original = 5 and cotizacion = 1400 and periodo_del_gasto = '2026-08-01'",
        [mundo.empresa],
      ),
    ).toBe(1);
  });

  it("el operador no ve «Gastos» en el menú y la lista y la alta salen cerradas", async () => {
    await crearAsignacionDeBase(mundo.mundo.dueno, mundo.empresa, persona, sucursal);
    const idDeUnGasto = (
      await mundo.mundo.dueno.query<{ id: string }>(
        "select id from comprobante_de_proveedor where empresa_id = $1 and naturaleza = 'GASTO' limit 1",
        [mundo.empresa],
      )
    ).rows[0]?.id as string;
    await conRol("OPERADOR");
    try {
      await ir("/compras");
      await abrirAreaDelMenu(pagina, "Compras");
      expect(
        await pagina
          .getByRole("navigation", { name: "Navegación principal" })
          .getByRole("link", { name: "Gastos", exact: true })
          .count(),
      ).toBe(0);
      await ir("/compras/gastos");
      await pagina.getByText(SIN_PERMISO).waitFor();
      await ir("/compras/gastos/nuevo");
      await pagina.getByText(GENERICO).waitFor();
      await ir(`/compras/gastos/${idDeUnGasto}/ajustar`);
      await pagina.getByText(GENERICO).waitFor();
    } finally {
      await conRol("GERENTE");
    }
    expect(vigilante.tomar()).toEqual([]);
  });
});
