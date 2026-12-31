import { randomUUID } from "node:crypto";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { PREFIJO_DE_NAVEGADOR } from "../../src/capacidades/autenticacion/host-de-autenticacion";
import { proveedorDeBase, claveDeCompra, huellaAlAzar } from "../integracion/compras-apoyo";
import { numeroUnico } from "../integracion/unicos";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * La cuenta del proveedor (Compras CP-2c-1) de punta a punta en la app REAL con un navegador real y un Postgres real, con la persona como GERENTE:
 *  - «Pagar a cuenta» desde la ficha del proveedor: transferencia por el total de una factura abierta y dos toques seguidos en «Guardar» = UN pago y UNA auditoría; la sección «Pagos» lo muestra.
 *  - «Anular» ese pago: la hoja pide el motivo y dos toques seguidos = UNA anulación; la sección dice «Anulado» y ya no ofrece anular.
 *  - «Registrar anticipo»: queda como saldo a favor (un pago y una auditoría aunque se toque dos veces).
 * Lo que no ven las pruebas de componentes: las acciones de servidor reales, la página con sus acciones ligadas (clave del intento, proveedor, ruta) y las lecturas reales del libro.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de compras: la cuenta del proveedor", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let sucursal = "";
  let persona = "";
  let proveedor = "";

  const ir = async (ruta: string, p: Page = pagina) => {
    await p.goto(`${mundo.url}${ruta}`);
    await p.waitForLoadState("networkidle");
  };
  const contar = async (consulta: string, parametros: unknown[]) =>
    Number((await mundo.mundo.dueno.query<{ n: string }>(consulta, parametros)).rows[0]?.n);
  const auditorias = (accion: string) =>
    contar(
      "select count(*)::text as n from auditoria_empresa where empresa_id = $1 and accion = $2",
      [mundo.empresa, accion],
    );
  const pagosDelProveedor = () =>
    contar(
      "select count(*)::text as n from pago_a_proveedor where empresa_id = $1 and proveedor_id = $2 and anula_a is null",
      [mundo.empresa, proveedor],
    );
  const anulaciones = () =>
    contar(
      "select count(*)::text as n from pago_a_proveedor where empresa_id = $1 and proveedor_id = $2 and anula_a is not null",
      [mundo.empresa, proveedor],
    );

  /** Una factura A (total 1210,00) con su cargo en el libro, cargada por SQL del dueño, como la deja «Registrar» (L1). */
  const facturaAbierta = async (): Promise<string> => {
    const c = mundo.mundo.dueno;
    const comprobanteId = randomUUID();
    await c.query("begin");
    try {
      await c.query(
        `insert into comprobante_de_proveedor (id, empresa_id, proveedor_id, clase, tipo, punto_de_venta, numero, fecha_del_comprobante, neto_gravado, no_gravado, exento,
           iva, tributos_total, credito_fiscal_computable, total_calculado, total_segun_factura, proveedor_razon_social, nivel, clave_idempotencia, huella, registrado_por)
         values ($1, $2, $3, 'FACTURA', 'FACTURA_A', 1, $4, '2026-11-10', 1000, 0, 0, 210, 0, 210, 1210, 1210, 'Carnes del Sur', 'CON_COMPROBANTE', $5, $6, $7)`,
        [
          comprobanteId,
          mundo.empresa,
          proveedor,
          numeroUnico(),
          claveDeCompra(),
          huellaAlAzar(),
          persona,
        ],
      );
      const asiento = await c.query<{ id: string }>(
        `insert into asiento_de_saldo (empresa_id, parte_id, sentido, clase, importe, origen_tipo, origen_id, origen_orden, clave_idempotencia, huella, hecho_en, registrado_por)
         values ($1, $2, 'A_PAGAR', 'CARGO_DE_FACTURA_DE_COMPRA', 1210, 'compras.factura', $3, 1, $4, $5, now(), $6) returning id`,
        [mundo.empresa, proveedor, comprobanteId, claveDeCompra(), huellaAlAzar(), persona],
      );
      await c.query(
        `insert into distribucion_de_asiento (empresa_id, asiento_id, sucursal_id, importe) values ($1, $2, $3, 1210)`,
        [mundo.empresa, asiento.rows[0]?.id, sucursal],
      );
      await c.query("commit");
    } catch (error) {
      await c.query("rollback");
      throw error;
    }
    return comprobanteId;
  };

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "clientes", "compras", "caja"],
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
    proveedor = await proveedorDeBase(c, { empresa: mundo.empresa, persona }, "Carnes del Sur");
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
    contexto = await navegador.newContext({ ignoreHTTPSErrors: true });
    await contexto.addCookies([
      ...mundo.cookies,
      {
        name: `${PREFIJO_DE_NAVEGADOR}pd_sucursal`,
        value: sucursal,
        domain: HOST_DEL_RECORRIDO,
        path: "/",
        httpOnly: true,
        secure: true,
      },
    ]);
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
  });
  afterAll(async () => {
    await navegador?.close();
    await mundo?.cerrar();
  });

  it("«Pagar a cuenta» desde la ficha del proveedor: dos toques seguidos en «Guardar» = UN pago y UNA auditoría; la sección «Pagos» lo muestra", async () => {
    await facturaAbierta();
    const antes = await auditorias("PAGO_A_CUENTA_DECLARADO");
    await ir(`/compras/proveedores/${proveedor}`);
    await pagina.getByRole("heading", { name: "Pagos" }).waitFor();
    await pagina.getByRole("button", { name: "Pagar a cuenta" }).click();
    const panel = pagina.getByRole("dialog");
    await panel.getByLabel("Medio 1").waitFor();
    expect(await panel.getByRole("button", { name: "Guardar" }).isDisabled()).toBe(true);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await panel.getByLabel("Medio 1").selectOption("TRANSFERENCIA");
    await panel.getByLabel("Importe transferido 1").fill("1210");
    await panel.getByText("Se cancela de la deuda: $ 1.210,00").waitFor();
    await panel.getByRole("button", { name: "Guardar" }).dblclick();
    await expect.poll(pagosDelProveedor).toBe(1);
    await pagina.getByRole("dialog").waitFor({ state: "detached" });
    await pagina.getByText("$ 1.210,00").first().waitFor();
    expect(await auditorias("PAGO_A_CUENTA_DECLARADO")).toBe(antes + 1);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("«Anular» el pago: la hoja pide el motivo y dos toques seguidos = UNA anulación; la sección dice «Anulado» y ya no ofrece anular ese pago", async () => {
    const anuladasAntes = await auditorias("PAGO_A_CUENTA_ANULADO");
    await ir(`/compras/proveedores/${proveedor}`);
    await pagina.getByRole("button", { name: "Anular" }).first().click();
    const hoja = pagina.getByRole("dialog");
    await hoja.getByLabel("Motivo").waitFor();
    expect(await hoja.getByRole("button", { name: "Anular" }).isDisabled()).toBe(true);
    await hoja.getByLabel("Motivo").fill("Se cargó dos veces");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await hoja.getByRole("button", { name: "Anular" }).dblclick();
    await pagina
      .getByText(/Anulado/)
      .first()
      .waitFor();
    expect(await anulaciones()).toBe(1);
    expect(await auditorias("PAGO_A_CUENTA_ANULADO")).toBe(anuladasAntes + 1);
    expect(await pagina.getByRole("button", { name: "Anular" }).count()).toBe(0);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("«Registrar anticipo»: queda a favor y dos toques seguidos son UN anticipo y UNA auditoría", async () => {
    const antes = await auditorias("ANTICIPO_REGISTRADO");
    const pagosAntes = await pagosDelProveedor();
    await ir(`/compras/proveedores/${proveedor}`);
    await pagina.getByRole("button", { name: "Registrar anticipo" }).click();
    const panel = pagina.getByRole("dialog");
    await panel.getByLabel("Medio 1").selectOption("TRANSFERENCIA");
    await panel.getByLabel("Importe transferido 1").fill("500");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await panel.getByRole("button", { name: "Guardar" }).dblclick();
    await expect.poll(pagosDelProveedor).toBe(pagosAntes + 1);
    await pagina.getByRole("dialog").waitFor({ state: "detached" });
    await pagina.getByText("$ 500,00").first().waitFor();
    expect(await auditorias("ANTICIPO_REGISTRADO")).toBe(antes + 1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("«Aplicar anticipo» desde la ficha: elige la factura, el importe se sugiere y dos toques seguidos = UNA aplicación y UNA auditoría; el anticipo sale de la lista cuando se agota", async () => {
    await facturaAbierta();
    const antes = await auditorias("ANTICIPO_APLICADO_A_FACTURA");
    await ir(`/compras/proveedores/${proveedor}`);
    await pagina.getByRole("heading", { name: "Anticipos sin factura aplicada" }).waitFor();
    await pagina.getByRole("button", { name: "Aplicar anticipo" }).first().click();
    const hoja = pagina.getByRole("dialog");
    await hoja.getByLabel("Factura").waitFor();
    expect(await hoja.getByLabel("Importe").inputValue()).toBe("500,00");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await hoja.getByRole("button", { name: "Aplicar anticipo" }).dblclick();
    await expect.poll(() => auditorias("ANTICIPO_APLICADO_A_FACTURA")).toBe(antes + 1);
    await pagina.getByRole("dialog").waitFor({ state: "detached" });
    expect(
      await pagina.getByRole("heading", { name: "Anticipos sin factura aplicada" }).count(),
    ).toBe(0);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("«Completar datos» de una retención: el listado dice «Falta», completar un dato con dos toques seguidos = UNA versión y UNA auditoría; el operador no ve la pantalla de pagos", async () => {
    await facturaAbierta();
    await ir(`/compras/proveedores/${proveedor}`);
    await pagina.getByRole("button", { name: "Pagar a cuenta" }).click();
    const panel = pagina.getByRole("dialog");
    await panel.getByLabel("Medio 1").selectOption("TRANSFERENCIA");
    await panel.getByLabel("Importe transferido 1").fill("1000");
    await panel.getByRole("button", { name: "Agregar retención" }).click();
    await panel.getByLabel("Tipo de retención 1").selectOption("SUSS");
    await panel.getByLabel("Importe 1").fill("210");
    await panel.getByText("Faltan datos del certificado").waitFor();
    await panel.getByRole("button", { name: "Guardar" }).click();
    await expect
      .poll(() =>
        contar("select count(*)::text as n from retencion_de_pago where empresa_id = $1", [
          mundo.empresa,
        ]),
      )
      .toBe(1);
    await pagina.getByRole("dialog").waitFor({ state: "detached" });
    const antes = await auditorias("RETENCION_DATOS_COMPLETADOS");
    await ir("/compras/retenciones-incompletas");
    await pagina.getByText("Falta", { exact: true }).first().waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await pagina.getByRole("button", { name: "Completar datos" }).first().click();
    const hoja = pagina.getByRole("dialog");
    await hoja.getByLabel("Régimen").fill("830");
    await hoja.getByRole("button", { name: "Guardar" }).dblclick();
    await expect.poll(() => auditorias("RETENCION_DATOS_COMPLETADOS")).toBe(antes + 1);
    await pagina.getByRole("dialog").waitFor({ state: "detached" });
    // Vuelve al listado con el período que se miraba (la ruta de vuelta lleva su `?desde=…&hasta=…`).
    expect(pagina.url()).toContain("/compras/retenciones-incompletas?desde=");
    expect(
      await contar("select count(*)::text as n from dato_de_retencion where empresa_id = $1", [
        mundo.empresa,
      ]),
    ).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("dos pestañas abiertas: la segunda avisa que entró otro pago, con su importe, y el mismo «Guardar» registra igual", async () => {
    await facturaAbierta();
    const pagosAntes = await pagosDelProveedor();
    const otraPestana = await contexto.newPage();
    const otroVigilante = await vigilar(otraPestana, HOST_DEL_RECORRIDO);
    const cargar = async (p: Page) => {
      await p.getByRole("button", { name: "Pagar a cuenta" }).click();
      const panel = p.getByRole("dialog");
      await panel.getByLabel("Medio 1").selectOption("TRANSFERENCIA");
      await panel.getByLabel("Importe transferido 1").fill("100");
      return panel;
    };
    await ir(`/compras/proveedores/${proveedor}`);
    await ir(`/compras/proveedores/${proveedor}`, otraPestana);
    const primero = await cargar(pagina);
    const segundo = await cargar(otraPestana);
    await primero.getByRole("button", { name: "Guardar" }).click();
    await expect.poll(pagosDelProveedor).toBe(pagosAntes + 1);
    await segundo.getByRole("button", { name: "Guardar" }).click();
    await segundo
      .getByText("Se registró otro pago de esta factura mientras mirabas la pantalla: $ 100,00.")
      .waitFor();
    expect(await pagosDelProveedor()).toBe(pagosAntes + 1);
    expect(await violacionesGravesDeAxe(otraPestana)).toEqual([]);
    await segundo.getByRole("button", { name: "Guardar" }).click();
    await expect.poll(pagosDelProveedor).toBe(pagosAntes + 2);
    await otraPestana.getByRole("dialog").waitFor({ state: "detached" });
    expect(vigilante.tomar()).toEqual([]);
    expect(otroVigilante.tomar()).toEqual([]);
    await otraPestana.close();
  });

  it("una ficha de un proveedor que no existe responde sin la sección de pagos", async () => {
    await ir("/compras/proveedores/0b0b0b0b-1111-4222-8333-444444444444");
    expect(await pagina.getByRole("button", { name: "Pagar a cuenta" }).count()).toBe(0);
  });

  it("«Recuperar saldo a favor» desde dos pestañas: entra una; la otra, con la hoja abierta, lee que los datos cambiaron y no puede registrar", async () => {
    await ir(`/compras/proveedores/${proveedor}`);
    await pagina.getByRole("button", { name: "Registrar anticipo" }).click();
    const panel = pagina.getByRole("dialog");
    await panel.getByLabel("Medio 1").selectOption("TRANSFERENCIA");
    await panel.getByLabel("Importe transferido 1").fill("50,25");
    await panel.getByRole("button", { name: "Guardar" }).click();
    await pagina.getByRole("dialog").waitFor({ state: "detached" });

    const abrirYLlenar = async (p: Page) => {
      await p.getByRole("button", { name: "Recuperar saldo a favor" }).click();
      const hoja = p.getByRole("dialog");
      await hoja.getByLabel("Medio").selectOption("TRANSFERENCIA");
      await hoja.getByLabel("Importe").fill("50,25");
      await hoja.getByLabel("Motivo").fill("Lo devolvió");
      return hoja;
    };
    await ir(`/compras/proveedores/${proveedor}`);
    const primera = await abrirYLlenar(pagina);
    const otra = await contexto.newPage();
    try {
      await otra.goto(pagina.url());
      await otra.waitForLoadState("networkidle");
      const segunda = await abrirYLlenar(otra);
      await segunda.getByRole("button", { name: "Registrar reintegro" }).click();
      await otra.getByRole("dialog").waitFor({ state: "detached" });
    } finally {
      await otra.close();
    }
    await primera.getByRole("button", { name: "Registrar reintegro" }).click();
    await primera.getByText(/Los datos cambiaron mientras los mirabas/).waitFor();
    await pagina.waitForLoadState("networkidle");
    // La ficha ya releyó (no queda saldo) y la hoja sigue a la vista, con lo escrito y sin poder registrar.
    expect(await primera.getByLabel("Motivo").inputValue()).toBe("Lo devolvió");
    expect(await primera.getByRole("button", { name: "Registrar reintegro" }).isDisabled()).toBe(
      true,
    );
    await primera.getByRole("button", { name: "Cancelar" }).click();
    expect(await pagina.getByRole("button", { name: "Recuperar saldo a favor" }).count()).toBe(0);
    vigilante.tomar();
  });

  it.each([360, 390])(
    "la ficha del proveedor no se pasa de ancho a %i px con la letra en 28 px",
    async (ancho) => {
      await pagina.setViewportSize({ width: ancho, height: 780 });
      try {
        await ir(`/compras/proveedores/${proveedor}`);
        await pagina.evaluate(`document.documentElement.style.fontSize = "28px"`);
        const sobran = await pagina.evaluate(
          `[...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5).map((e) => e.tagName + "." + e.className + " " + Math.round(e.getBoundingClientRect().right) + " " + (e.textContent || "").slice(0, 40)).slice(0, 25)`,
        );
        expect(sobran).toEqual([]);
        expect(
          await pagina.evaluate(
            "document.documentElement.scrollWidth - document.documentElement.clientWidth",
          ),
        ).toBeLessThanOrEqual(0);
        expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      } finally {
        await pagina.setViewportSize({ width: 1280, height: 720 });
      }
    },
  );
});
