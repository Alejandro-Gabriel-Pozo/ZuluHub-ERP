import { randomUUID } from "node:crypto";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { PREFIJO_DE_NAVEGADOR } from "../../src/capacidades/autenticacion/host-de-autenticacion";
import { productoDeBase } from "../integracion/catalogo-apoyo";
import { crearAsignacionDeBase } from "../integracion/fixtures-identidad";
import { proveedorDeBase } from "../integracion/compras-apoyo";
import { depositoDeBase, existenciaDe } from "../integracion/stock-apoyo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { abrirAreaDelMenu } from "./apoyo/menu";

/**
 * «ÓRDENES DE COMPRA» de punta a punta en la app REAL con un navegador real (N4): desde el menú, el gerente arma una orden (un DOBLE CLIC real en «Guardar» es UN borrador), la pide (un doble clic real es UN número),
 * recibe contra ella (el formulario de recibir viene con el proveedor y lo que falta), confirma la recepción y la orden pasa a «Recibida parcial» (calculado, no guardado); anula otra con motivo (un doble clic real es
 * UNA anulación); y una orden con recepciones no se anula. El operador mira sin precios y sin botones. Lo que no ven las pruebas de componentes ni las de integración: las acciones de Next con su clave, el menú y el rol que
 * sale de la base.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)(
  "recorrido de «Órdenes de compra»: del menú a «Recibida parcial»",
  () => {
    let mundo: MundoDelRecorrido;
    let navegador: Browser;
    let contexto: BrowserContext;
    let pagina: Page;
    let vigilante: Vigilante;
    let m: { empresa: string; persona: string; sucursal: string };
    let deposito = "";
    let articulo = "";

    const dueno = () => mundo.mundo.dueno;
    const ir = async (p: Page, ruta: string) => {
      const respuesta = await p.goto(`${mundo.url}${ruta}`);
      await p.waitForLoadState("networkidle");
      return respuesta;
    };
    const sinViolacionesDeAxe = async (p: Page = pagina) =>
      expect(await violacionesGravesDeAxe(p)).toEqual([]);
    const contar = async (sql: string, parametros: unknown[]) =>
      Number((await dueno().query<{ n: string }>(sql, parametros)).rows[0]?.n);
    const ordenes = (estado?: string) =>
      estado === undefined
        ? contar("select count(*) as n from orden_de_compra where empresa_id = $1", [mundo.empresa])
        : contar(
            "select count(*) as n from orden_de_compra where empresa_id = $1 and estado = $2",
            [mundo.empresa, estado],
          );
    const auditadas = (accion: string) =>
      contar("select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = $2", [
        mundo.empresa,
        accion,
      ]);
    const conRol = async (rol: "OPERADOR" | "GERENTE") => {
      const c = dueno();
      await c.query("begin");
      try {
        await c.query("set local session_replication_role = replica");
        await c.query("update membresia set rol = $3 where empresa_id = $1 and persona_id = $2", [
          mundo.empresa,
          m.persona,
          rol,
        ]);
        await c.query("commit");
      } catch (error) {
        await c.query("rollback");
        throw error;
      }
    };

    /** «Nueva orden» desde la lista: elige el proveedor, agrega la harina con su cantidad y, si se pide, su precio. */
    async function armarLaOrden(p: Page, cantidad: string, precio = "") {
      await ir(p, "/compras/ordenes");
      await p.getByRole("link", { name: "Nueva orden" }).click();
      await p.waitForURL(/\/compras\/ordenes\/nueva$/);
      await p.getByRole("combobox", { name: "Proveedor" }).pressSequentially("Distribuidora");
      await p.getByRole("option", { name: /Distribuidora Central/ }).click();
      await p.getByRole("combobox", { name: "Agregar producto" }).pressSequentially("Harina");
      await p.getByRole("option", { name: /Harina 000/ }).click();
      await p.getByLabel(/^Cantidad/).pressSequentially(cantidad);
      if (precio !== "") await p.getByLabel("Precio", { exact: true }).pressSequentially(precio);
    }

    beforeAll(async () => {
      if (base === null) return;
      mundo = await armarMundoDelRecorrido(base, {
        modulosAdicionales: ["catalogo", "clientes", "compras", "stock"],
        perillas: {
          recepcion_separada: { tipo: "INTERRUPTOR", encendida: true },
          conciliacion_de_tres_vias: { tipo: "INTERRUPTOR", encendida: true },
        },
        activarModulosEnDesarrollo: true,
      });
      const c = dueno();
      const sucursal = (
        await c.query<{ id: string }>("select id from sucursal where empresa_id = $1 limit 1", [
          mundo.empresa,
        ])
      ).rows[0]?.id as string;
      const persona = (
        await c.query<{ persona_id: string }>(
          "select persona_id from membresia where empresa_id = $1 limit 1",
          [mundo.empresa],
        )
      ).rows[0]?.persona_id as string;
      m = { empresa: mundo.empresa, persona, sucursal };
      await c.query(
        "insert into configuracion_de_compras (empresa_id, nivel) values ($1, 'TRES_VIAS') on conflict (empresa_id) do update set nivel = 'TRES_VIAS'",
        [mundo.empresa],
      );
      await conRol("GERENTE");
      await crearAsignacionDeBase(c, mundo.empresa, persona, sucursal);
      await proveedorDeBase(c, m, "Distribuidora Central");
      deposito = await depositoDeBase(c, m);
      const producto = await productoDeBase(c, mundo.empresa, {
        nombre: "Harina 000",
        clase: "MATERIA_PRIMA",
        unidadBase: "KILOGRAMO",
        dimension: "MASA",
      });
      articulo = randomUUID();
      await c.query(
        `insert into articulo_de_stock (id, empresa_id, producto_id, unidad_de_stock_id, dimension) values ($1, $2, $3, 'KILOGRAMO', 'MASA')`,
        [articulo, mundo.empresa, producto],
      );
      const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
      navegador = await chromium.launch({
        ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
        args: ["--no-proxy-server"],
      });
      contexto = await navegador.newContext({ ignoreHTTPSErrors: true });
      await contexto.addCookies([
        ...mundo.cookies,
        {
          // La misma cookie que pone el servidor (`COOKIE_DE_SUCURSAL`, que no se puede importar acá: es de `server-only`).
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

    it("el gerente llega desde el menú a «Órdenes de compra»; la lista vacía dice «Sin resultados» y ofrece «Nueva orden»", async () => {
      await ir(pagina, "/compras");
      const menu = pagina.getByRole("navigation", { name: "Navegación principal" });
      await abrirAreaDelMenu(pagina, "Compras");
      const entrada = menu.getByRole("link", { name: "Órdenes de compra", exact: true });
      await entrada.waitFor();
      expect(await entrada.getAttribute("href")).toBe("/compras/ordenes");
      await entrada.click();
      await pagina.waitForURL(/\/compras\/ordenes$/);
      await pagina.getByText("Sin resultados").waitFor();
      await pagina.getByRole("link", { name: "Nueva orden" }).waitFor();
      await sinViolacionesDeAxe();
      expect(vigilante.tomar()).toEqual([]);
    });

    it("«Nueva orden»: un DOBLE CLIC real en «Guardar» es UN borrador (sin número, «Sin precio» no es cero) y abre su detalle con «Pedir» y «Anular», sin «Recibir»", async () => {
      await armarLaOrden(pagina, "10");
      await pagina.getByRole("button", { name: "Guardar", exact: true }).waitFor();
      await sinViolacionesDeAxe();
      expect(await ordenes()).toBe(0);
      await pagina.getByRole("button", { name: "Guardar", exact: true }).dblclick();
      await pagina.waitForURL(/\/compras\/ordenes\/[0-9a-f-]{36}$/);
      await pagina.getByRole("heading", { name: "Borrador" }).waitFor();
      await pagina.getByText("Harina 000").waitFor();
      await pagina.getByText("Sin precio", { exact: true }).waitFor();
      expect(await ordenes()).toBe(1);
      expect(await ordenes("BORRADOR")).toBe(1);
      expect(await auditadas("ORDEN_DE_COMPRA_CREADA")).toBe(1);
      expect(
        await contar(
          "select count(*) as n from linea_de_orden where empresa_id = $1 and precio_unitario is null",
          [mundo.empresa],
        ),
      ).toBe(1);
      await pagina.getByRole("button", { name: "Pedir", exact: true }).waitFor();
      await pagina.getByRole("button", { name: "Anular", exact: true }).waitFor();
      expect(await pagina.getByRole("link", { name: "Recibir" }).count()).toBe(0);
      await sinViolacionesDeAxe();
      expect(vigilante.tomar()).toEqual([]);
    });

    it("«Pedir»: un DOBLE CLIC real es UN número; la orden queda «Pedida» y «Sin recibir», ya no se puede pedir y ofrece «Recibir»; aparece en la lista", async () => {
      await pagina.getByRole("button", { name: "Pedir", exact: true }).dblclick();
      await pagina.getByRole("heading", { name: "Orden 1" }).waitFor();
      await pagina.getByText("Pedida", { exact: true }).waitFor();
      await pagina.getByText("Sin recibir", { exact: true }).waitFor();
      expect(await ordenes("PEDIDA")).toBe(1);
      expect(await auditadas("ORDEN_DE_COMPRA_PEDIDA")).toBe(1);
      expect(
        await contar(
          "select count(*) as n from orden_de_compra where empresa_id = $1 and numero = 1",
          [mundo.empresa],
        ),
      ).toBe(1);
      expect(await pagina.getByRole("button", { name: "Pedir", exact: true }).count()).toBe(0);
      await pagina.getByRole("link", { name: "Recibir" }).waitFor();
      await ir(pagina, "/compras/ordenes");
      await pagina
        .getByRole("link", { name: /^Orden 1 · Distribuidora Central, Pedida · Sin recibir/ })
        .waitFor();
      await sinViolacionesDeAxe();
      expect(vigilante.tomar()).toEqual([]);
    });

    it("«Recibir» desde la orden: viene con el proveedor fijo y lo que falta; se recibe 4 de 10, se confirma la recepción y la orden pasa a «Recibida parcial» (calculado)", async () => {
      await pagina.getByRole("link", { name: /^Orden 1 ·/ }).click();
      await pagina.getByRole("link", { name: "Recibir" }).click();
      await pagina.waitForURL(/\/compras\/recepciones\/recibir\?orden=[0-9a-f-]{36}$/);
      await pagina.getByLabel("Cantidad").waitFor();
      expect(await pagina.getByLabel("Cantidad").inputValue()).toBe("10");
      expect(await pagina.getByRole("combobox", { name: "Proveedor" }).inputValue()).toBe(
        "Distribuidora Central",
      );
      expect(await pagina.getByRole("combobox", { name: "Proveedor" }).isDisabled()).toBe(true);
      expect(await pagina.getByRole("button", { name: "Agregar proveedor" }).count()).toBe(0);
      await sinViolacionesDeAxe();
      await pagina.getByLabel("Cantidad").fill("");
      await pagina.getByLabel("Cantidad").pressSequentially("4");
      await pagina.getByRole("button", { name: "Recibir", exact: true }).dblclick();
      await pagina.waitForURL(/\/compras\/recepciones\/[0-9a-f-]{36}$/);
      await pagina.getByText("Por confirmar", { exact: true }).waitFor();
      expect(
        await contar(
          "select count(*) as n from linea_de_recepcion_de_orden where empresa_id = $1",
          [mundo.empresa],
        ),
      ).toBe(1);
      // Todavía no es stock ni está recibido: la orden sigue «Sin recibir».
      await ir(pagina, "/compras/ordenes");
      await pagina.getByText(/Pedida · Sin recibir/).waitFor();
      await ir(pagina, "/compras/recepciones");
      await pagina.getByRole("link", { name: /^Recepción \d+ · Distribuidora Central/ }).click();
      await pagina.getByRole("button", { name: "Confirmar recepción" }).dblclick();
      await pagina.getByText("Recibida sin facturar", { exact: true }).waitFor();
      expect(await existenciaDe(dueno(), deposito, articulo)).toBe("4.0000");
      await ir(pagina, "/compras/ordenes");
      await pagina.getByText(/Pedida · Recibida parcial/).waitFor();
      await pagina.getByRole("link", { name: /^Orden 1 ·/ }).click();
      await pagina.getByText("Recibida parcial", { exact: true }).waitFor();
      await pagina.getByText(/Pedido: 10 Kilogramo/).waitFor();
      await pagina.getByText(/Recibido: 4 Kilogramo/).waitFor();
      await sinViolacionesDeAxe();
      expect(vigilante.tomar()).toEqual([]);
    });

    it("una orden con recepciones no se anula: el genérico, sigue «Pedida» y no queda auditoría de anulación", async () => {
      await pagina.getByRole("button", { name: "Anular", exact: true }).click();
      const hoja = pagina.getByRole("dialog");
      await hoja.getByLabel("Motivo").pressSequentially("Se pidió de más");
      await hoja.getByRole("button", { name: "Anular", exact: true }).click();
      await hoja.getByText("Esta acción no está permitida").waitFor();
      expect(await ordenes("PEDIDA")).toBe(1);
      expect(await auditadas("ORDEN_DE_COMPRA_ANULADA")).toBe(0);
      await sinViolacionesDeAxe();
      await hoja.getByRole("button", { name: "Cancelar" }).click();
    });

    it("«Anular» un borrador pide el motivo; un DOBLE CLIC real es UNA anulación, queda «Anulada» y sin botones; nada se borra", async () => {
      await armarLaOrden(pagina, "3", "1500");
      await pagina.getByRole("button", { name: "Guardar", exact: true }).click();
      await pagina.waitForURL(/\/compras\/ordenes\/[0-9a-f-]{36}$/);
      await pagina.getByRole("heading", { name: "Borrador" }).waitFor();
      await pagina.getByText("$ 1.500,00").waitFor();
      await pagina.getByRole("button", { name: "Anular", exact: true }).click();
      const hoja = pagina.getByRole("dialog");
      expect(await hoja.getByRole("button", { name: "Anular", exact: true }).isDisabled()).toBe(
        true,
      );
      await hoja.getByLabel("Motivo").pressSequentially("Se equivocó el proveedor");
      await hoja.getByRole("button", { name: "Anular", exact: true }).dblclick();
      await pagina.getByText("Anulada", { exact: true }).waitFor();
      expect(await ordenes()).toBe(2);
      expect(await ordenes("ANULADA")).toBe(1);
      expect(await auditadas("ORDEN_DE_COMPRA_ANULADA")).toBe(1);
      expect(await pagina.getByRole("button", { name: "Pedir", exact: true }).count()).toBe(0);
      expect(await pagina.getByRole("button", { name: "Anular", exact: true }).count()).toBe(0);
      await sinViolacionesDeAxe();
      expect(vigilante.tomar()).toEqual([]);
    });

    it("el operador mira la lista y el detalle (sin precios) y no ve ningún botón; no puede abrir «Nueva orden»; una orden que no existe es el genérico", async () => {
      await conRol("OPERADOR");
      await ir(pagina, "/compras/ordenes");
      await pagina.getByRole("link", { name: /^Orden 1 ·/ }).waitFor();
      expect(await pagina.getByRole("link", { name: "Nueva orden" }).count()).toBe(0);
      await pagina.getByRole("link", { name: /^Orden 1 ·/ }).click();
      await pagina.getByText(/Pedido: 10 Kilogramo/).waitFor();
      expect(await pagina.locator("body").innerText()).not.toContain("$");
      expect(await pagina.getByRole("button", { name: "Anular", exact: true }).count()).toBe(0);
      expect(await pagina.getByRole("button", { name: "Pedir", exact: true }).count()).toBe(0);
      await sinViolacionesDeAxe();
      await ir(pagina, "/compras/ordenes/nueva");
      await pagina.getByText("Esta acción no está permitida").waitFor();
      await ir(pagina, `/compras/ordenes/${randomUUID()}`);
      await pagina.getByText("Esta acción no está permitida").waitFor();
    });
  },
);
