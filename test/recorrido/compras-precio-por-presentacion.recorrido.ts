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
 * «Precio por» sigue a «Cómo se compra» en «Nueva compra» (hallazgo E1-02, dinero). Con «Caja x24» elegida, el precio que se carga es el de la CAJA: el costo por unidad de stock sale de dividirlo
 * por el contenido y el total es el de las cajas compradas. Sin el arreglo, «Precio por» quedaba en «Unidad» y el costo salía 24 veces de más (el precio de la caja tomado como precio de una unidad).
 * Se corre en un teléfono (390 × 844).
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de «Precio por» con presentaciones (móvil)", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let deposito = "";
  let articulo = "";
  let caja = "";

  const dueno = () => mundo.mundo.dueno;
  const ir = async (p: Page, ruta: string) => {
    await p.goto(`${mundo.url}${ruta}`);
    await p.waitForLoadState("networkidle");
  };
  const recepciones = async () =>
    Number(
      (
        await dueno().query<{ n: string }>(
          "select count(*) as n from recepcion where empresa_id = $1",
          [mundo.empresa],
        )
      ).rows[0]?.n,
    );

  async function elegirCajaYCantidad(p: Page, cantidad: string) {
    await ir(p, "/compras/nueva");
    await p.getByRole("combobox", { name: "Proveedor" }).pressSequentially("Distribuidora");
    await p.getByRole("option", { name: /Distribuidora Sur/ }).click();
    await p.getByRole("combobox", { name: "Agregar producto" }).pressSequentially("Gaseosa");
    await p.getByRole("option", { name: /Gaseosa cola/ }).click();
    await p.getByLabel(/Cómo se compra/).selectOption(`presentacion:${caja}`);
    await p.getByLabel("Cantidad").pressSequentially(cantidad);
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
    const m = { empresa: mundo.empresa, persona, sucursal };
    await proveedorDeBase(c, m, "Distribuidora Sur");
    deposito = await depositoDeBase(c, m);
    const gaseosa = await productoDeBase(c, mundo.empresa, {
      nombre: "Gaseosa cola",
      clase: "REVENTA",
      unidadBase: "UNIDAD",
      dimension: "CONTEO",
    });
    articulo = randomUUID();
    await c.query(
      `insert into articulo_de_stock (id, empresa_id, producto_id, unidad_de_stock_id, dimension) values ($1, $2, $3, 'UNIDAD', 'CONTEO')`,
      [articulo, mundo.empresa, gaseosa],
    );
    caja = (
      await c.query<{ id: string }>(
        `insert into presentacion_de_producto (empresa_id, producto_id, nombre, nombre_clave, cantidad)
         values ($1, $2, 'Caja x24', 'caja x24', 24) returning id`,
        [mundo.empresa, gaseosa],
      )
    ).rows[0]?.id as string;
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
    contexto = await navegador.newContext({
      ignoreHTTPSErrors: true,
      viewport: { width: 390, height: 844 },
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

  it("al elegir «Caja x24» «Precio por» pasa a la caja: $ 24.000 la caja da $ 1.000 por unidad y un total de $ 48.000 por 2 cajas, sin tocar «Precio por»", async () => {
    await elegirCajaYCantidad(pagina, "2");
    expect(await pagina.getByLabel(/Precio por/).inputValue()).toBe("PRESENTACION");
    await pagina.getByLabel("Precio", { exact: true }).pressSequentially("24000");
    await pagina.getByText("Entra a tu stock: 48 Unidad").waitFor();
    await pagina.getByText("Costo por unidad de stock: $ 1.000,00").waitFor();
    await pagina.getByText("$ 48.000,00").first().waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    const antes = await recepciones();
    await pagina.getByRole("button", { name: "Comprar y recibir" }).dblclick();
    await pagina.waitForURL(/\/compras\/[0-9a-f-]{36}$/);
    expect(await recepciones()).toBe(antes + 1);
    expect(await existenciaDe(dueno(), deposito, articulo)).toBe("48.0000");
    const costo = (
      await dueno().query<{ costo: string }>(
        "select costo_por_unidad_de_stock::text as costo from linea_de_recepcion where empresa_id = $1 order by registrado_en desc limit 1",
        [mundo.empresa],
      )
    ).rows[0]?.costo;
    expect(costo).toMatch(/^1000(\.0+)?$/);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("cambiar «Cómo se compra» deja «Precio por» coherente: de la caja a la unidad vuelve a la unidad y de la unidad a la caja pasa a la caja", async () => {
    await elegirCajaYCantidad(pagina, "1");
    expect(await pagina.getByLabel(/Precio por/).inputValue()).toBe("PRESENTACION");
    await pagina.getByLabel(/Cómo se compra/).selectOption("UNIDAD");
    expect(await pagina.getByLabel(/Precio por/).inputValue()).toBe("UNIDAD");
    await pagina.getByLabel(/Cómo se compra/).selectOption(`presentacion:${caja}`);
    expect(await pagina.getByLabel(/Precio por/).inputValue()).toBe("PRESENTACION");
  });
});
