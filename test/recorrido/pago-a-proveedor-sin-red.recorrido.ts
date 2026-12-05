import { randomUUID } from "node:crypto";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { PREFIJO_DE_NAVEGADOR } from "../../src/capacidades/autenticacion/host-de-autenticacion";
import { proveedorDeBase, claveDeCompra, huellaAlAzar } from "../integracion/compras-apoyo";
import { numeroUnico } from "../integracion/unicos";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «Pagar a cuenta» desde la ficha del proveedor en un CELULAR (390 x 844, táctil) con la app REAL y la red mala (hallazgo F-04 de la prueba en celular):
 *  - la red se corta ANTES de que el pedido llegue: no se tira la pantalla («Algo salió mal»), el panel sigue con lo cargado, dice «Verificando si se registró…» y «Reintentar» manda el MISMO pedido y deja UN pago y UNA auditoría;
 *  - el servidor registra el pago pero la RESPUESTA se pierde: «Reintentar» (y dos toques seguidos) devuelven el mismo pago: sigue habiendo UN pago y UNA auditoría.
 * Lo que no ven las pruebas de componentes: la acción de servidor real con su clave ligada por la página, que viaja igual en cada reintento.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)(
  "recorrido en celular: el pago a un proveedor con la red cortada o la respuesta perdida",
  () => {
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
      vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
    });
    afterAll(async () => {
      await navegador?.close();
      await mundo?.cerrar();
    });

    const abrirElPanel = async () => {
      await facturaAbierta();
      await ir(`/compras/proveedores/${proveedor}`);
      await pagina.getByRole("button", { name: "Pagar a cuenta" }).click();
      const panel = pagina.getByRole("dialog");
      await panel.getByLabel("Medio 1").selectOption("TRANSFERENCIA");
      await panel.getByLabel("Importe transferido 1").fill("1210");
      await panel.getByText("Se cancela de la deuda: $ 1.210,00").waitFor();
      return panel;
    };
    const esLaAccion = (url: URL) => url.pathname.includes(`/compras/proveedores/${proveedor}`);

    it("la red se corta antes de que el pedido llegue: el panel sigue con lo cargado, «Reintentar» manda el mismo pedido y queda UN pago", async () => {
      const pagosAntes = await pagosDelProveedor();
      const auditoriasAntes = await auditorias("PAGO_A_CUENTA_DECLARADO");
      const panel = await abrirElPanel();
      await pagina.route(esLaAccion, async (ruta) =>
        ruta.request().method() === "POST" ? ruta.abort("connectionfailed") : ruta.continue(),
      );
      await panel.getByRole("button", { name: "Guardar" }).click();
      await panel.getByText("Verificando si se registró…").first().waitFor();
      // No se tiró la pantalla: el panel sigue con lo cargado y nada se registró.
      expect(await pagina.getByText("Algo salió mal").count()).toBe(0);
      expect(await panel.getByLabel("Importe transferido 1").inputValue()).toContain("1.210");
      expect(await pagosDelProveedor()).toBe(pagosAntes);
      await pagina.unroute(esLaAccion);
      await panel.getByRole("button", { name: "Reintentar" }).dblclick();
      await expect.poll(pagosDelProveedor).toBe(pagosAntes + 1);
      await pagina.getByRole("dialog").waitFor({ state: "detached" });
      expect(await auditorias("PAGO_A_CUENTA_DECLARADO")).toBe(auditoriasAntes + 1);
      expect(vigilante.tomar().filter((h) => !h.includes("ERR_CONNECTION_FAILED"))).toEqual([]);
    });

    it("el servidor registra el pago y la respuesta se pierde: «Reintentar» devuelve el mismo pago, sin duplicar", async () => {
      const pagosAntes = await pagosDelProveedor();
      const auditoriasAntes = await auditorias("PAGO_A_CUENTA_DECLARADO");
      const panel = await abrirElPanel();
      let pedidos = 0;
      await pagina.route(esLaAccion, async (ruta) => {
        if (ruta.request().method() !== "POST") return ruta.continue();
        pedidos++;
        // Node no resuelve `*.localhost` como el navegador: el pedido va a la dirección local con el `Host` de siempre.
        const original = new URL(ruta.request().url());
        await ruta.fetch({
          url: `https://127.0.0.1:${original.port}${original.pathname}${original.search}`,
          headers: { ...ruta.request().headers(), host: original.host },
        });
        return ruta.abort("connectionreset");
      });
      await panel.getByRole("button", { name: "Guardar" }).click();
      await panel.getByText("Verificando si se registró…").first().waitFor();
      expect(await pagosDelProveedor()).toBe(pagosAntes + 1);
      await pagina.unroute(esLaAccion);
      await panel.getByRole("button", { name: "Reintentar" }).dblclick();
      await pagina.getByRole("dialog").waitFor({ state: "detached" });
      expect(pedidos).toBe(1);
      expect(await pagosDelProveedor()).toBe(pagosAntes + 1);
      expect(await auditorias("PAGO_A_CUENTA_DECLARADO")).toBe(auditoriasAntes + 1);
    });
  },
);
