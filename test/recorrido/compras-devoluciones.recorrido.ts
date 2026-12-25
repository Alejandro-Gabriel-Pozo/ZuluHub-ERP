import { randomUUID } from "node:crypto";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { PREFIJO_DE_NAVEGADOR } from "../../src/capacidades/autenticacion/host-de-autenticacion";
import { productoDeBase } from "../integracion/catalogo-apoyo";
import { claveDeCompra, huellaAlAzar, proveedorDeBase } from "../integracion/compras-apoyo";
import { intentoDelDueno } from "../integracion/fiscal-apoyo";
import { crearAsignacionDeBase } from "../integracion/fixtures-identidad";
import {
  depositoDeBase,
  entrada,
  escribirMovimiento,
  existenciaDe,
} from "../integracion/stock-apoyo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { abrirElMenuLateral } from "./apoyo/menu";

/**
 * «DEVOLUCIONES AL PROVEEDOR» de punta a punta en la app REAL con un navegador real y un Postgres real (Compras N4): el gerente entra por el MENÚ de Compras, abre «Devolver al proveedor», elige el proveedor, la
 * razón y la cantidad de lo que hay en el depósito de rechazo, y un DOBLE CLIC real es UNA devolución y UNA salida de stock; el detalle la muestra; «Anular devolución» pide el motivo y la mercadería vuelve con un
 * registro espejo (un doble clic, un solo espejo); dos pestañas anulando a la vez dejan un solo espejo; el operador ve la lista pero no devuelve (sin botón y la hoja es el genérico); y ningún componente rompe
 * en el navegador (sin errores de consola ni violaciones graves de accesibilidad). Lo que no ven las pruebas de componentes ni las de integración: las acciones de Next con su clave, el menú por rol y perilla
 * y el rol que sale de la base.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)(
  "recorrido de «Devoluciones al proveedor»: del menú a «Anular devolución»",
  () => {
    let mundo: MundoDelRecorrido;
    let navegador: Browser;
    let contexto: BrowserContext;
    let pagina: Page;
    let vigilante: Vigilante;
    let m: { empresa: string; persona: string; sucursal: string };
    let rechazo = "";
    let articulo = "";
    let compra = "";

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
    const devoluciones = (estado?: string) =>
      contar(
        "select count(*) as n from devolucion_a_proveedor where empresa_id = $1 and ($2::text is null or estado = $2)",
        [mundo.empresa, estado ?? null],
      );
    const salidas = () =>
      contar(
        "select count(*) as n from movimiento_de_stock where empresa_id = $1 and origen_tipo = 'DEVOLUCION_A_PROVEEDOR'",
        [mundo.empresa],
      );
    const auditorias = (accion: string) =>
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
      await conRol("GERENTE");
      await crearAsignacionDeBase(c, mundo.empresa, persona, sucursal);
      // La empresa compra en el nivel de tres vías (el de las devoluciones al proveedor).
      await c.query(
        "insert into configuracion_de_compras (empresa_id, nivel) values ($1, 'TRES_VIAS') on conflict (empresa_id) do update set nivel = 'TRES_VIAS'",
        [mundo.empresa],
      );
      const proveedor = await proveedorDeBase(c, m, "Distribuidora Central");
      rechazo = await depositoDeBase(c, m, { nombre: "Rechazo", uso: "RECHAZO" });
      const producto = await productoDeBase(c, mundo.empresa, {
        nombre: "Harina 000",
        clase: "MATERIA_PRIMA",
        unidadBase: "KILOGRAMO",
        dimension: "MASA",
      });
      // Una compra confirmada de 24 kg de harina de ese proveedor en la sucursal: de la que se elige que viene lo devuelto (DEC-COM-191).
      compra = randomUUID();
      await c.query("begin");
      try {
        await c.query(
          `insert into recepcion (id, empresa_id, sucursal_id, proveedor_id, nivel, hecho_en, clave_idempotencia, huella, registrado_por)
           values ($1, $2, $3, $4, 'COMPRA_SIMPLE', now(), $5, $6, $7)`,
          [compra, mundo.empresa, sucursal, proveedor, claveDeCompra(), huellaAlAzar(), persona],
        );
        await c.query(
          `insert into linea_de_recepcion (empresa_id, recepcion_id, numero, producto_id, unidad_de_compra_id, cantidad_de_compra, cantidad_en_stock)
           values ($1, $2, 1, $3, 'KILOGRAMO', 24, 24)`,
          [mundo.empresa, compra, producto],
        );
        await c.query("commit");
      } catch (error) {
        await c.query("rollback");
        throw error;
      }
      articulo = randomUUID();
      await c.query(
        `insert into articulo_de_stock (id, empresa_id, producto_id, unidad_de_stock_id, dimension) values ($1, $2, $3, 'KILOGRAMO', 'MASA')`,
        [articulo, mundo.empresa, producto],
      );
      // 24 kg en el depósito de rechazo: llegaron por una recepción (la base solo deja entrar ahí lo comprado).
      await c.query("begin");
      try {
        const escrito = await escribirMovimiento(
          (t, p) => intentoDelDueno(c, t, p),
          mundo.empresa,
          entrada(m, rechazo, articulo, "24", {
            origen: { tipo: "RECEPCION", id: randomUUID() },
          }),
        );
        if (!escrito.resultado.ok) throw new Error(escrito.resultado.mensaje);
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

    it("el gerente entra por el menú de Compras a «Devoluciones al proveedor» y la lista vacía dice «Sin resultados»", async () => {
      await ir(pagina, "/");
      const menu = await abrirElMenuLateral(pagina);
      const entradaDelMenu = menu.locator('a[href="/compras/devoluciones"]');
      await entradaDelMenu.waitFor({ state: "attached" });
      // El clic va directo al enlace (cuelga del desplegable del área), como el toque.
      await entradaDelMenu.dispatchEvent("click");
      await pagina.waitForURL(/\/compras\/devoluciones$/);
      await pagina.getByRole("heading", { name: "Devoluciones al proveedor" }).waitFor();
      await pagina.getByText("Sin resultados").waitFor();
      await pagina.getByRole("link", { name: "Devolver al proveedor" }).waitFor();
      await sinViolacionesDeAxe();
      expect(vigilante.tomar()).toEqual([]);
    });

    it("«Devolver al proveedor»: muestra lo que hay en el depósito de rechazo; un DOBLE CLIC real es UNA devolución y UNA salida de stock, y abre su detalle", async () => {
      await pagina.getByRole("link", { name: "Devolver al proveedor" }).click();
      await pagina.waitForURL(/\/compras\/devoluciones\/nueva$/);
      await pagina.getByRole("heading", { name: "Harina 000" }).waitFor();
      await pagina.getByText("24 Kilogramo").waitFor();
      expect(await pagina.getByLabel("Depósito").count()).toBe(0);
      const devolver = pagina.getByRole("button", { name: "Devolver al proveedor", exact: true });
      expect(await devolver.isDisabled()).toBe(true);
      await pagina.getByRole("combobox", { name: "Proveedor" }).pressSequentially("Distribuidora");
      await pagina.getByRole("option", { name: /Distribuidora Central/ }).click();
      await pagina.getByLabel("Motivo de la devolución").selectOption({ label: "Temperatura" });
      await pagina.getByLabel("Cantidad a devolver").pressSequentially("10");
      await pagina.getByLabel("Número", { exact: true }).pressSequentially("R-0001");
      await pagina.getByLabel("Fecha del remito").fill("2026-11-30");
      await sinViolacionesDeAxe();
      expect(await devoluciones()).toBe(0);
      await devolver.dblclick();
      await pagina.waitForURL(/\/compras\/devoluciones\/[0-9a-f-]{36}$/);
      await pagina.getByRole("heading", { name: /^Devolución \d+$/ }).waitFor();
      await pagina.getByText("Harina 000").waitFor();
      await pagina.getByText("10 Kilogramo").waitFor();
      await pagina.getByText("Temperatura").waitFor();
      await pagina.getByText("R-0001 · 30/11/2026").waitFor();
      expect(await devoluciones()).toBe(1);
      expect(await salidas()).toBe(1);
      expect(await existenciaDe(dueno(), rechazo, articulo)).toBe("14.0000");
      expect(await auditorias("DEVOLUCION_REGISTRADA")).toBe(1);
      await sinViolacionesDeAxe();
      expect(vigilante.tomar()).toEqual([]);
    });

    it("la lista muestra la devolución con su proveedor y motivo; sin cantidades escritas no se puede devolver", async () => {
      await ir(pagina, "/compras/devoluciones");
      await pagina
        .getByRole("link", { name: /Devolución \d+ · Distribuidora Central, Temperatura/ })
        .waitFor();
      await sinViolacionesDeAxe();
      await ir(pagina, "/compras/devoluciones/nueva");
      await pagina.getByRole("heading", { name: "Harina 000" }).waitFor();
      await pagina.getByText("14 Kilogramo").waitFor();
      expect(
        await pagina
          .getByRole("button", { name: "Devolver al proveedor", exact: true })
          .isDisabled(),
      ).toBe(true);
      expect(vigilante.tomar()).toEqual([]);
    });

    it("«Anular devolución» pide el motivo, devuelve la mercadería con un registro espejo y un DOBLE CLIC es UN solo espejo", async () => {
      await ir(pagina, "/compras/devoluciones");
      await pagina.getByRole("link", { name: /Devolución \d+ · Distribuidora Central/ }).click();
      await pagina.waitForURL(/\/compras\/devoluciones\/[0-9a-f-]{36}$/);
      await pagina.getByRole("button", { name: "Anular devolución" }).click();
      const hoja = pagina.getByRole("dialog");
      expect(await hoja.getByRole("button", { name: "Anular", exact: true }).isDisabled()).toBe(
        true,
      );
      await hoja.getByLabel("Motivo").pressSequentially("Se cargó de más");
      await sinViolacionesDeAxe();
      await hoja.getByRole("button", { name: "Anular", exact: true }).dblclick();
      await pagina.getByText("Anulada", { exact: true }).waitFor();
      await pagina.getByText("Se cargó de más").waitFor();
      expect(await pagina.getByRole("button", { name: "Anular devolución" }).count()).toBe(0);
      expect(await devoluciones("ANULADA")).toBe(1);
      expect(await existenciaDe(dueno(), rechazo, articulo)).toBe("24.0000");
      expect(await auditorias("DEVOLUCION_ANULADA")).toBe(1);
      await sinViolacionesDeAxe();
      expect(vigilante.tomar()).toEqual([]);
    });

    it("dos pestañas anulan la misma devolución a la vez: UN solo espejo y la mercadería vuelve una sola vez", async () => {
      await ir(pagina, "/compras/devoluciones/nueva");
      await pagina.getByRole("combobox", { name: "Proveedor" }).pressSequentially("Distribuidora");
      await pagina.getByRole("option", { name: /Distribuidora Central/ }).click();
      await pagina.getByLabel("Motivo de la devolución").selectOption({ label: "Temperatura" });
      await pagina.getByLabel("Cantidad a devolver").pressSequentially("6");
      await pagina.getByRole("button", { name: "Devolver al proveedor", exact: true }).click();
      await pagina.waitForURL(/\/compras\/devoluciones\/[0-9a-f-]{36}$/);
      expect(await existenciaDe(dueno(), rechazo, articulo)).toBe("18.0000");
      const ruta = new URL(pagina.url()).pathname;
      const otra = await contexto.newPage();
      try {
        await Promise.all([ir(pagina, ruta), ir(otra, ruta)]);
        for (const p of [pagina, otra]) {
          await p.getByRole("button", { name: "Anular devolución" }).click();
          await p.getByRole("dialog").getByLabel("Motivo").pressSequentially("Error");
        }
        await Promise.all([
          pagina.getByRole("dialog").getByRole("button", { name: "Anular", exact: true }).click(),
          otra.getByRole("dialog").getByRole("button", { name: "Anular", exact: true }).click(),
        ]);
        await Promise.all([
          pagina.getByText("Anulada", { exact: true }).waitFor(),
          otra.getByText("Anulada", { exact: true }).waitFor(),
        ]);
        expect(await existenciaDe(dueno(), rechazo, articulo)).toBe("24.0000");
        expect(await auditorias("DEVOLUCION_ANULADA")).toBe(2);
      } finally {
        await otra.close();
      }
    });

    it("el operador ve la lista pero no devuelve: sin enlace «Devolver al proveedor», la hoja es el genérico y no anula; un id inválido o ajeno es el genérico", async () => {
      await conRol("OPERADOR");
      await ir(pagina, "/compras/devoluciones");
      await pagina
        .getByRole("link", { name: /Devolución \d+ · Distribuidora Central/ })
        .first()
        .waitFor();
      expect(await pagina.getByRole("link", { name: "Devolver al proveedor" }).count()).toBe(0);
      await ir(pagina, "/compras/devoluciones/nueva");
      await pagina.getByText("No tenés permiso para hacer esto.").waitFor();
      expect(await pagina.getByRole("button", { name: "Devolver al proveedor" }).count()).toBe(0);
      await pagina.getByRole("link", { name: /Devolución/ }).count();
      await ir(pagina, "/compras/devoluciones/no-es-un-id");
      await pagina.getByText("Esta acción no está permitida").waitFor();
      await ir(pagina, `/compras/devoluciones/${randomUUID()}`);
      await pagina.getByText("Esta acción no está permitida").waitFor();
      expect(await devoluciones()).toBe(2);
      expect(vigilante.tomar()).toEqual([]);
    });

    it("elegir de qué compra viene: el selector ofrece la compra del proveedor con lo recibido, «Sin elegir» sale como siempre y la elegida deja la devolución vinculada (el tope lo pone lo recibido)", async () => {
      await conRol("GERENTE");
      await ir(pagina, "/compras/devoluciones/nueva");
      await pagina.getByRole("heading", { name: "Harina 000" }).waitFor();
      await pagina.getByRole("combobox", { name: "Proveedor" }).pressSequentially("Distribuidora");
      await pagina.getByRole("option", { name: /Distribuidora Central/ }).click();
      await pagina.getByLabel("Motivo de la devolución").selectOption({ label: "Temperatura" });
      // Sin cantidad escrita no se ofrece la compra; con cantidad, sí, con «Sin elegir» de entrada.
      expect(await pagina.getByLabel("Compra", { exact: true }).count()).toBe(0);
      await pagina.getByLabel("Cantidad a devolver").pressSequentially("5");
      const selector = pagina.getByLabel("Compra", { exact: true });
      await selector.waitFor();
      expect(await selector.inputValue()).toBe("");
      const opcion = selector.locator("option").nth(1);
      expect(await opcion.textContent()).toMatch(
        /^Compra \d+ · \d{2}\/\d{2}\/\d{4} · Recibido 24 Kilogramo$/,
      );
      await selector.selectOption({ index: 1 });
      await sinViolacionesDeAxe();
      await pagina.getByRole("button", { name: "Devolver al proveedor", exact: true }).click();
      await pagina.waitForURL(/\/compras\/devoluciones\/[0-9a-f-]{36}$/);
      expect(
        await contar(
          "select count(*) as n from linea_de_devolucion where empresa_id = $1 and recepcion_id = $2 and linea_de_recepcion = 1",
          [mundo.empresa, compra],
        ),
      ).toBe(1);
      expect(await existenciaDe(dueno(), rechazo, articulo)).toBe("19.0000");
      expect(vigilante.tomar()).toEqual([]);
    });

    it("sin recepción separada (nivel «Con factura»): el menú ofrece Devoluciones y no se puede devolver sin elegir de qué compra viene", async () => {
      await conRol("GERENTE");
      await dueno().query(
        "update configuracion_de_compras set nivel = 'CON_COMPROBANTE' where empresa_id = $1",
        [mundo.empresa],
      );
      const antes = await devoluciones();
      await ir(pagina, "/");
      const menu = await abrirElMenuLateral(pagina);
      await menu.locator('a[href="/compras/devoluciones"]').waitFor({ state: "attached" });
      await ir(pagina, "/compras/devoluciones/nueva");
      await pagina.getByRole("combobox", { name: "Proveedor" }).pressSequentially("Distribuidora");
      await pagina.getByRole("option", { name: /Distribuidora Central/ }).click();
      await pagina.getByLabel("Motivo de la devolución").selectOption({ label: "Temperatura" });
      await pagina.getByLabel("Cantidad a devolver").pressSequentially("2");
      const devolver = pagina.getByRole("button", { name: "Devolver al proveedor", exact: true });
      const selector = pagina.getByLabel("Compra");
      await selector.waitFor();
      expect(await devolver.isDisabled()).toBe(true);
      await selector.selectOption(`${compra}|1`);
      await devolver.dblclick();
      await pagina.waitForURL(/\/compras\/devoluciones\/[0-9a-f-]{36}$/);
      expect(await devoluciones()).toBe(antes + 1);
      await sinViolacionesDeAxe();
      expect(vigilante.tomar()).toEqual([]);
    });
  },
);
