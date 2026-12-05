import { randomUUID } from "node:crypto";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { PREFIJO_DE_NAVEGADOR } from "../../src/capacidades/autenticacion/host-de-autenticacion";
import { proveedorDeBase, claveDeCompra, huellaAlAzar } from "../integracion/compras-apoyo";
import { numeroUnico } from "../integracion/unicos";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";

/**
 * El estado de cuenta del proveedor en un CELULAR real (390 x 844, táctil) con la app REAL: ningún renglón se monta sobre otro, ninguno se sale de su recuadro, el correo no se parte letra por letra y la página no
 * desborda. Lo que no ven las pruebas de componentes: la hoja de estilos compilada de la app. Previene: la fila «fecha · Factura · Saldo» superpuesta (hallazgo F-01 de la prueba en celular).
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("celular: estado de cuenta del proveedor", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let proveedor = "";
  let persona = "";
  let sucursal = "";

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
    contexto = await navegador.newContext({
      ignoreHTTPSErrors: true,
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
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
  });
  afterAll(async () => {
    await navegador?.close();
    await mundo?.cerrar();
  });

  it("los renglones del estado de cuenta no se montan ni se salen del recuadro", async () => {
    const c = mundo.mundo.dueno;
    const comprobanteId = randomUUID();
    await c.query("begin");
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
    await pagina.goto(`${mundo.url}/compras/proveedores/${proveedor}`);
    await pagina.waitForLoadState("networkidle");
    const lineas = pagina
      .locator("h3", { hasText: "Estado de cuenta" })
      .locator("xpath=..")
      .locator(":scope > div");
    expect(await lineas.count()).toBeGreaterThan(0);
    // Sin desborde horizontal de la página.
    expect(
      await pagina.evaluate<boolean>("document.documentElement.scrollWidth <= window.innerWidth"),
    ).toBe(true);
    for (let n = 0; n < (await lineas.count()); n++) {
      const marco = await lineas.nth(n).boundingBox();
      expect(marco).not.toBeNull();
      const hijos = lineas.nth(n).locator(":scope > *");
      const cajas = [];
      for (let i = 0; i < (await hijos.count()); i++) {
        cajas.push({
          caja: await hijos.nth(i).boundingBox(),
          texto: await hijos.nth(i).innerText(),
        });
      }
      for (const [i, h] of cajas.entries()) {
        if (h.caja === null || marco === null) throw new Error("renglón sin caja");
        // Cada renglón queda dentro de su recuadro.
        expect(h.caja.x).toBeGreaterThanOrEqual(marco.x - 1);
        expect(h.caja.x + h.caja.width).toBeLessThanOrEqual(marco.x + marco.width + 1);
        // El correo y los textos cortos no se parten letra por letra.
        expect(h.caja.height).toBeLessThan(70);
        // Ningún renglón se monta sobre otro.
        for (const o of cajas.slice(i + 1)) {
          if (o.caja === null) throw new Error("renglón sin caja");
          const seMonta =
            h.caja.x < o.caja.x + o.caja.width - 1 &&
            o.caja.x < h.caja.x + h.caja.width - 1 &&
            h.caja.y < o.caja.y + o.caja.height - 1 &&
            o.caja.y < h.caja.y + h.caja.height - 1;
          expect(seMonta, `«${h.texto}» se monta sobre «${o.texto}»`).toBe(false);
        }
      }
    }
  });
});
