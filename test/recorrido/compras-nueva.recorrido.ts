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

/**
 * «NUEVA COMPRA» de punta a punta en la app REAL con un navegador real (Compras PR 6b): la lista ofrece «Nueva compra»; se elige el proveedor, se agrega el producto, el servidor dice lo que entra al
 * stock ANTES de guardar, y «Comprar y recibir» abre la ficha. Lo que no ven las pruebas de componentes ni las de integración: las acciones de Next con su clave (un doble clic real en el botón es UNA compra y
 * UNA entrada de stock), dos pestañas comprando a la vez el mismo producto (el stock suma las dos), el remito repetido, el alta de proveedor sin salir de la compra (un doble clic es UN proveedor) y que
 * ningún componente rompa en el navegador.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de «Nueva compra»: de la lista a la ficha", () => {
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
  const recepciones = () =>
    contar("select count(*) as n from recepcion where empresa_id = $1", [mundo.empresa]);

  /** Elige el proveedor y agrega el producto, con cantidad y precio. */
  async function cargar(p: Page, cantidad: string, precio: string) {
    await ir(p, "/compras/nueva");
    await p.getByRole("combobox", { name: "Proveedor" }).pressSequentially("Carnes");
    await p.getByRole("option", { name: /Carnes del Sur/ }).click();
    await p.getByRole("combobox", { name: "Agregar producto" }).pressSequentially("Bife");
    await p.getByRole("option", { name: /Bife de chorizo/ }).click();
    await p.getByLabel("Cantidad").pressSequentially(cantidad);
    await p.getByLabel("Precio", { exact: true }).pressSequentially(precio);
  }

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "clientes", "compras", "stock"],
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
    // La persona pasa a ser operadora de SU sucursal (carga compras; el rol sale de la base).
    await c.query("begin");
    try {
      await c.query("set local session_replication_role = replica");
      await c.query(
        "update membresia set rol = 'OPERADOR' where empresa_id = $1 and persona_id = $2",
        [mundo.empresa, persona],
      );
      await c.query("commit");
    } catch (error) {
      await c.query("rollback");
      throw error;
    }
    await crearAsignacionDeBase(c, mundo.empresa, persona, sucursal);
    m = { empresa: mundo.empresa, persona, sucursal };
    await proveedorDeBase(c, m, "Carnes del Sur");
    deposito = await depositoDeBase(c, m);
    const producto = await productoDeBase(c, mundo.empresa, {
      nombre: "Bife de chorizo",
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

  it("la lista ofrece «Nueva compra»; el servidor dice lo que entra al stock antes de guardar; un DOBLE CLIC en «Comprar y recibir» es UNA compra y UNA entrada de stock, y abre la ficha", async () => {
    await ir(pagina, "/compras");
    await pagina.getByRole("link", { name: "Nueva compra" }).click();
    await pagina.waitForURL(/\/compras\/nueva$/);
    await cargar(pagina, "2", "11000");
    await pagina.getByText("Entra a tu stock: 2 Kilogramo").waitFor();
    await pagina.getByText("Costo por unidad de stock: $ 11.000,00").waitFor();
    await pagina.getByText("Total", { exact: true }).waitFor();
    await sinViolacionesDeAxe();
    expect(await recepciones()).toBe(0);
    await pagina.getByRole("button", { name: "Comprar y recibir" }).dblclick();
    await pagina.waitForURL(/\/compras\/[0-9a-f-]{36}$/);
    await pagina.getByRole("heading", { name: /^Compra \d+$/ }).waitFor();
    await pagina.getByText("Bife de chorizo").waitFor();
    await pagina.getByText(/Entra a tu stock: 2 Kilogramo/).waitFor();
    expect(await recepciones()).toBe(1);
    expect(
      await contar("select count(*) as n from movimiento_de_stock where deposito_id = $1", [
        deposito,
      ]),
    ).toBe(1);
    expect(await existenciaDe(dueno(), deposito, articulo)).toBe("2.0000");
    expect(
      await contar(
        "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = 'COMPRA_REGISTRADA'",
        [mundo.empresa],
      ),
    ).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("tocar los buscadores de proveedor y de producto VACÍOS abre su lista con lo que hay, sin escribir nada", async () => {
    await pagina.goto(`${mundo.url}/compras/nueva`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("combobox", { name: "Proveedor" }).click();
    await pagina.getByRole("option", { name: /Carnes del Sur/ }).click();
    await pagina.getByRole("combobox", { name: "Agregar producto" }).click();
    await pagina.getByRole("option", { name: /Bife de chorizo/ }).waitFor();
    expect(vigilante.tomar()).toEqual([]);
  });

  it("dos pestañas compran el mismo producto a la vez: las dos compras quedan y el stock suma las dos", async () => {
    const otra = await contexto.newPage();
    try {
      await Promise.all([cargar(pagina, "3", "11000"), cargar(otra, "4", "11000")]);
      await Promise.all([
        pagina.getByRole("button", { name: "Comprar y recibir" }).click(),
        otra.getByRole("button", { name: "Comprar y recibir" }).click(),
      ]);
      await Promise.all([
        pagina.waitForURL(/\/compras\/[0-9a-f-]{36}$/),
        otra.waitForURL(/\/compras\/[0-9a-f-]{36}$/),
      ]);
      expect(await recepciones()).toBe(3);
      expect(await existenciaDe(dueno(), deposito, articulo)).toBe("9.0000");
    } finally {
      await otra.close();
    }
  });

  it("un remito ya cargado del mismo proveedor se rechaza con su texto, no navega y no entra stock", async () => {
    const remito = async () => {
      await pagina.getByLabel("Punto de venta").pressSequentially("2");
      await pagina.getByLabel("Número", { exact: true }).pressSequentially("7842");
      await pagina.getByLabel("Fecha del remito").fill("2026-11-05");
    };
    await cargar(pagina, "1", "11000");
    await remito();
    await pagina.getByRole("button", { name: "Comprar y recibir" }).click();
    await pagina.waitForURL(/\/compras\/[0-9a-f-]{36}$/);
    const antes = await existenciaDe(dueno(), deposito, articulo);
    await cargar(pagina, "1", "11000");
    await remito();
    await pagina.getByRole("button", { name: "Comprar y recibir" }).click();
    await pagina.getByText("Ese remito ya está cargado").waitFor();
    expect(pagina.url()).toMatch(/\/compras\/nueva$/);
    expect(await existenciaDe(dueno(), deposito, articulo)).toBe(antes);
    await sinViolacionesDeAxe();
  });

  it("«Agregar proveedor» sin salir de la compra: un doble clic crea UN proveedor con el rol Proveedor y queda elegido", async () => {
    await ir(pagina, "/compras/nueva");
    await pagina.getByRole("button", { name: "Agregar proveedor" }).click();
    await pagina.getByLabel("Razón social").pressSequentially("Verdulería Oeste");
    await sinViolacionesDeAxe();
    await pagina.getByRole("button", { name: "Agregar", exact: true }).dblclick();
    await pagina.getByRole("combobox", { name: "Proveedor" }).waitFor();
    await expect
      .poll(async () => pagina.getByRole("combobox", { name: "Proveedor" }).inputValue())
      .toBe("Verdulería Oeste");
    expect(
      await contar(
        `select count(*) as n from parte p join parte_rol r on r.parte_id = p.id and r.empresa_id = p.empresa_id
          where p.empresa_id = $1 and p.nombre = 'Verdulería Oeste' and r.rol = 'PROVEEDOR'`,
        [mundo.empresa],
      ),
    ).toBe(1);
  });

  it("un nombre de proveedor repetido avisa pero no bloquea: el segundo «Agregar» lo agrega igual", async () => {
    await ir(pagina, "/compras/nueva");
    await pagina.getByRole("button", { name: "Agregar proveedor" }).click();
    await pagina.getByLabel("Razón social").pressSequentially("Verdulería Oeste");
    await pagina.getByRole("button", { name: "Agregar", exact: true }).click();
    await pagina.getByText("Ya existe un proveedor con ese nombre").waitFor();
    await pagina.getByRole("button", { name: "Agregar", exact: true }).click();
    await expect
      .poll(async () => pagina.getByRole("combobox", { name: "Proveedor" }).inputValue())
      .toBe("Verdulería Oeste");
    expect(
      await contar(
        "select count(*) as n from parte where empresa_id = $1 and nombre = 'Verdulería Oeste'",
        [mundo.empresa],
      ),
    ).toBe(2);
  });

  it("con una PRESENTACIÓN: «Caja de 12» a $ 12.000 la caja; el servidor dice que entran 24 unidades; un doble clic es UNA compra y entra el stock una sola vez", async () => {
    const c = dueno();
    const gaseosa = await productoDeBase(c, mundo.empresa, {
      nombre: "Gaseosa cola",
      clase: "REVENTA",
      unidadBase: "UNIDAD",
      dimension: "CONTEO",
    });
    const articuloDeGaseosa = randomUUID();
    await c.query(
      `insert into articulo_de_stock (id, empresa_id, producto_id, unidad_de_stock_id, dimension) values ($1, $2, $3, 'UNIDAD', 'CONTEO')`,
      [articuloDeGaseosa, mundo.empresa, gaseosa],
    );
    const caja = (
      await c.query<{ id: string }>(
        `insert into presentacion_de_producto (empresa_id, producto_id, nombre, nombre_clave, cantidad)
         values ($1, $2, 'Caja de 12', 'caja de 12', 12) returning id`,
        [mundo.empresa, gaseosa],
      )
    ).rows[0]?.id as string;
    const antes = await recepciones();
    await ir(pagina, "/compras/nueva");
    await pagina.getByRole("combobox", { name: "Proveedor" }).pressSequentially("Carnes");
    await pagina.getByRole("option", { name: /Carnes del Sur/ }).click();
    await pagina.getByRole("combobox", { name: "Agregar producto" }).pressSequentially("Gaseosa");
    await pagina.getByRole("option", { name: /Gaseosa cola/ }).click();
    await pagina.getByLabel(/Cómo se compra/).selectOption(`presentacion:${caja}`);
    await pagina.getByLabel("Cantidad").pressSequentially("2");
    await pagina.getByLabel(/Precio por/).selectOption("PRESENTACION");
    await pagina.getByLabel("Precio", { exact: true }).pressSequentially("12000");
    await pagina.getByText("Entra a tu stock: 24 Unidad").waitFor();
    await pagina.getByText("Costo por unidad de stock: $ 1.000,00").waitFor();
    await sinViolacionesDeAxe();
    await pagina.getByRole("button", { name: "Comprar y recibir" }).dblclick();
    await pagina.waitForURL(/\/compras\/[0-9a-f-]{36}$/);
    expect(await recepciones()).toBe(antes + 1);
    expect(await existenciaDe(c, deposito, articuloDeGaseosa)).toBe("24.0000");
    expect(
      await contar(
        "select count(*) as n from renglon_de_movimiento where deposito_id = $1 and articulo_id = $2",
        [deposito, articuloDeGaseosa],
      ),
    ).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("«Nuevo producto»: quien opera no lo ve; un gerente crea el producto sin salir de la compra y un DOBLE CLIC en «Guardar» es UN producto, que queda como renglón", async () => {
    await ir(pagina, "/compras/nueva");
    expect(await pagina.getByRole("button", { name: "Nuevo producto" }).count()).toBe(0);
    const c = dueno();
    await c.query("begin");
    try {
      await c.query("set local session_replication_role = replica");
      await c.query(
        "update membresia set rol = 'GERENTE' where empresa_id = $1 and persona_id = $2",
        [m.empresa, m.persona],
      );
      await c.query("commit");
    } catch (error) {
      await c.query("rollback");
      throw error;
    }
    await ir(pagina, "/compras/nueva");
    await pagina.getByRole("button", { name: "Nuevo producto" }).click();
    await pagina.getByLabel("Nombre").pressSequentially("Carbón de quebracho");
    await pagina.getByLabel("Unidad", { exact: true }).selectOption("KILOGRAMO");
    await pagina.getByLabel("Alícuota de IVA").selectOption("21");
    await sinViolacionesDeAxe();
    await pagina.getByRole("button", { name: "Guardar" }).dblclick();
    await pagina.getByRole("button", { name: "Guardar" }).waitFor({ state: "detached" });
    await pagina.getByText("Carbón de quebracho").waitFor();
    await pagina.getByLabel("Cantidad").waitFor();
    expect(
      await contar(
        "select count(*) as n from producto where empresa_id = $1 and nombre = $2 and alicuota_iva = '21'",
        [m.empresa, "Carbón de quebracho"],
      ),
    ).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });
});
