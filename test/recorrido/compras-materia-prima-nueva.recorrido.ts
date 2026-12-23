import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { PREFIJO_DE_NAVEGADOR } from "../../src/capacidades/autenticacion/host-de-autenticacion";
import { productoDeBase } from "../integracion/catalogo-apoyo";
import { crearAsignacionDeBase } from "../integracion/fixtures-identidad";
import { proveedorDeBase } from "../integracion/compras-apoyo";
import { depositoDeBase } from "../integracion/stock-apoyo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * Una MATERIA PRIMA NUEVA se compra y su stock se mueve (hallazgo E1-01, stock). Se da de alta por «Nuevo producto» SIN tocar nada del stock (la ficha no tiene la casilla en el alta) y se compra: la
 * materia prima nace controlando stock (decisión del dueño), «Entra a tu stock» se dice porque de verdad entra y las existencias quedan en lo comprado. Sin el arreglo la materia prima nacía sin
 * control: la compra mostraba «Entra a tu stock: 20 Kilogramo» y no movía nada (existencias vacías). Se corre en un teléfono (390 × 844).
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido: materia prima nueva, compra y stock (móvil)", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let deposito = "";

  const dueno = () => mundo.mundo.dueno;
  const ir = async (ruta: string) => {
    await pagina.goto(`${mundo.url}${ruta}`);
    await pagina.waitForLoadState("networkidle");
  };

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
    await crearAsignacionDeBase(c, mundo.empresa, persona, sucursal);
    const m = { empresa: mundo.empresa, persona, sucursal };
    await proveedorDeBase(c, m, "Carnes del Sur");
    deposito = await depositoDeBase(c, m);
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

  it("se da de alta una materia prima por «Nuevo producto», se compran 20 kg y entran al stock: la compra lo dice porque es verdad y las existencias quedan en 20", async () => {
    await ir("/catalogo/productos/nuevo");
    await pagina.getByLabel("Qué es").selectOption("MATERIA_PRIMA");
    await pagina.getByLabel("Nombre", { exact: true }).pressSequentially("Harina de prueba");
    await pagina.getByLabel("Unidad", { exact: true }).selectOption("KILOGRAMO");
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await pagina.waitForURL(/\/catalogo\/productos\/[0-9a-f-]{36}/);
    const producto = (
      await dueno().query<{ id: string }>(
        "select id from producto where empresa_id = $1 and nombre = 'Harina de prueba'",
        [mundo.empresa],
      )
    ).rows[0]?.id as string;
    // Nació controlando stock sin que nadie tocara nada.
    expect(
      Number(
        (
          await dueno().query<{ n: string }>(
            "select count(*) as n from articulo_de_stock where producto_id = $1 and activo",
            [producto],
          )
        ).rows[0]?.n,
      ),
    ).toBe(1);

    await ir("/compras/nueva");
    await pagina.getByRole("combobox", { name: "Proveedor" }).pressSequentially("Carnes");
    await pagina.getByRole("option", { name: /Carnes del Sur/ }).click();
    await pagina.getByRole("combobox", { name: "Agregar producto" }).pressSequentially("Harina");
    await pagina.getByRole("option", { name: /Harina de prueba/ }).click();
    await pagina.getByLabel("Cantidad").pressSequentially("20");
    await pagina.getByLabel("Precio", { exact: true }).pressSequentially("1500");
    await pagina.getByText("Entra a tu stock: 20 Kilogramo").waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await pagina.getByRole("button", { name: "Comprar y recibir" }).click();
    await pagina.waitForURL(/\/compras\/[0-9a-f-]{36}$/);
    await pagina.getByText(/Entra a tu stock: 20 Kilogramo/).waitFor();
    const existencia = (
      await dueno().query<{ cantidad: string }>(
        `select coalesce(sum(r.cantidad), 0)::text as cantidad
           from renglon_de_movimiento r
           join articulo_de_stock a on a.id = r.articulo_id and a.empresa_id = r.empresa_id
          where r.deposito_id = $1 and a.producto_id = $2`,
        [deposito, producto],
      )
    ).rows[0]?.cantidad;
    expect(Number(existencia)).toBe(20);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("un producto que NO controla stock (creado antes, sin artículo) se compra pero la pantalla NO dice «Entra a tu stock» y no se mueve nada", async () => {
    // Un producto de antes del arreglo: sin artículo de stock (no controla).
    await productoDeBase(dueno(), mundo.empresa, {
      nombre: "Sal vieja",
      clase: "MATERIA_PRIMA",
      unidadBase: "KILOGRAMO",
      dimension: "MASA",
    });
    await ir("/compras/nueva");
    await pagina.getByRole("combobox", { name: "Proveedor" }).pressSequentially("Carnes");
    await pagina.getByRole("option", { name: /Carnes del Sur/ }).click();
    await pagina.getByRole("combobox", { name: "Agregar producto" }).pressSequentially("Sal");
    await pagina.getByRole("option", { name: /Sal vieja/ }).click();
    await pagina.getByLabel("Cantidad").pressSequentially("5");
    await pagina.getByLabel("Precio", { exact: true }).pressSequentially("800");
    await pagina.getByText("Costo por unidad de stock: $ 800,00").waitFor();
    expect(await pagina.getByText(/Entra a tu stock/).count()).toBe(0);
    await pagina.getByRole("button", { name: "Comprar y recibir" }).click();
    await pagina.waitForURL(/\/compras\/[0-9a-f-]{36}$/);
    await pagina.getByText("Sal vieja").waitFor();
    expect(await pagina.getByText(/Entra a tu stock/).count()).toBe(0);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("una Reventa nace SIN controlar stock y con la casilla «Se controla el stock» tildada nace con su artículo de stock activo", async () => {
    const articulos = async (nombre: string) =>
      Number(
        (
          await dueno().query<{ n: string }>(
            `select count(*) as n
               from articulo_de_stock a
               join producto p on p.id = a.producto_id and p.empresa_id = a.empresa_id
              where p.empresa_id = $1 and p.nombre = $2 and a.activo`,
            [mundo.empresa, nombre],
          )
        ).rows[0]?.n,
      );
    const alta = async (nombre: string, controla: boolean) => {
      await ir("/catalogo/productos/nuevo");
      await pagina.getByLabel("Qué es").selectOption("REVENTA");
      await pagina.getByLabel("Nombre", { exact: true }).pressSequentially(nombre);
      await pagina.getByLabel("Alícuota de IVA").selectOption({ index: 1 });
      const casilla = pagina.getByLabel("Se controla el stock");
      expect(await casilla.isChecked()).toBe(false);
      if (controla) await casilla.check();
      await pagina.getByRole("button", { name: "Guardar" }).click();
      await pagina.waitForURL(/\/catalogo\/productos\/[0-9a-f-]{36}/);
    };
    await alta("Gaseosa sin control", false);
    expect(await articulos("Gaseosa sin control")).toBe(0);
    await alta("Gaseosa con control", true);
    expect(await articulos("Gaseosa con control")).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("al cargar la factura de una compra sin facturar, el IVA arranca con el de la ficha y los dos avisos aparecen sin frenar la carga", async () => {
    await dueno().query(
      "update producto set alicuota_iva = '10.5' where empresa_id = $1 and nombre = 'Harina de prueba'",
      [mundo.empresa],
    );
    await ir("/compras/nueva");
    await pagina.getByRole("combobox", { name: "Proveedor" }).pressSequentially("Carnes");
    await pagina.getByRole("option", { name: /Carnes del Sur/ }).click();
    await pagina.getByRole("combobox", { name: "Agregar producto" }).pressSequentially("Harina");
    await pagina.getByRole("option", { name: /Harina de prueba/ }).click();
    await pagina.getByLabel("Cantidad").pressSequentially("10");
    await pagina.getByLabel("Precio", { exact: true }).pressSequentially("100");
    await pagina.getByRole("button", { name: "Comprar y recibir" }).click();
    await pagina.waitForURL(/\/compras\/[0-9a-f-]{36}$/);
    // «Cargar factura» sobre una compra solo existe en el nivel «Con factura»: la compra se hizo sin factura y después se activa.
    await dueno().query(
      "insert into configuracion_de_compras (empresa_id, nivel) values ($1, 'CON_COMPROBANTE') on conflict (empresa_id) do update set nivel = 'CON_COMPROBANTE'",
      [mundo.empresa],
    );
    await pagina.reload();
    await pagina.getByRole("link", { name: "Cargar factura" }).click();
    await pagina.waitForURL(/\/cargar-factura$/);
    await pagina.getByLabel("Tipo").selectOption("FACTURA_A");
    expect(await pagina.getByLabel("IVA: Harina de prueba").inputValue()).toBe("10.5");
    await pagina.getByLabel("Cantidad facturada").fill("12");
    await pagina.getByLabel("Precio neto").fill("130");
    await pagina.getByText("La factura trae más cantidad que la recibida").waitFor();
    await pagina.getByText("La factura trae otro precio que el del stock").waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });
});
