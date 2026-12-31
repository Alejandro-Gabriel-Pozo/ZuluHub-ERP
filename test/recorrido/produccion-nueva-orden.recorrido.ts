import { randomUUID } from "node:crypto";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { productoDeBase } from "../integracion/catalogo-apoyo";
import { depositoDeBase } from "../integracion/stock-apoyo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, type Vigilante } from "./apoyo/vigilante";

/**
 * «Nueva orden» con lo que la persona escribe, en la app REAL: el vencimiento de un producto que lo pide y «¿Cuánto queda de…?» llegan al servidor. Previene que la acción de la web pierda un campo en
 * silencio (la orden no se podía abrir, o la respuesta se guardaba como «No sé» y la existencia quedaba mal).
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de los campos de «Nueva orden»", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let prepizza = { producto: "", articulo: "" };
  let salsa = { producto: "", articulo: "" };
  let depositoDeVenta = "";

  const ir = async (ruta: string) => {
    const respuesta = await pagina.goto(`${mundo.url}${ruta}`);
    await pagina.waitForLoadState("networkidle");
    return respuesta;
  };
  const consulta = async <T extends Record<string, unknown>>(texto: string, p: unknown[] = []) =>
    (await mundo.mundo.dueno.query<T>(texto, p)).rows;
  const articulo = async (nombre: string, clase: "MATERIA_PRIMA" | "ELABORADO") => {
    const producto = await productoDeBase(mundo.mundo.dueno, mundo.empresa, {
      nombre,
      clase,
      unidadBase: "KILOGRAMO",
      dimension: "MASA",
    });
    const id = randomUUID();
    await consulta(
      "insert into articulo_de_stock (id, empresa_id, producto_id, unidad_de_stock_id, dimension) values ($1, $2, $3, 'KILOGRAMO', 'MASA')",
      [id, mundo.empresa, producto],
    );
    return { producto, articulo: id };
  };

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulos: ["facturacion", "catalogo", "stock", "produccion"],
      perillas: {
        produccion: { tipo: "INTERRUPTOR", encendida: true },
        lotes: { tipo: "INTERRUPTOR", encendida: true },
      },
      activarModulosEnDesarrollo: true,
    });
    const c = mundo.mundo.dueno;
    const persona = (
      await consulta<{ id: string }>(
        "select persona_id as id from membresia where empresa_id = $1 limit 1",
        [mundo.empresa],
      )
    )[0]?.id;
    const sucursal =
      (
        await consulta<{ id: string }>("select id from sucursal where empresa_id = $1 limit 1", [
          mundo.empresa,
        ])
      )[0]?.id ?? "";
    depositoDeVenta = await depositoDeBase(
      c,
      { empresa: mundo.empresa, sucursal },
      { deVenta: true },
    );

    const harina = await articulo("Harina", "MATERIA_PRIMA");
    const conReceta = async (nombre: string) => {
      const a = await articulo(nombre, "ELABORADO");
      await consulta("begin");
      const composicion = (
        await consulta<{ id: string }>(
          "insert into composicion (empresa_id, producto_id, numero, rinde, creada_por, creada_en) values ($1, $2, 1, 1, $3, now()) returning id",
          [mundo.empresa, a.producto, persona],
        )
      )[0]?.id;
      await consulta(
        "insert into componente_de_composicion (empresa_id, composicion_id, numero, articulo_id, cantidad, unidad_id, dimension) values ($1, $2, 1, $3, 0.5, 'KILOGRAMO', 'MASA')",
        [mundo.empresa, composicion, harina.articulo],
      );
      await consulta("commit");
      return a;
    };
    prepizza = await conReceta("Prepizza");
    salsa = await conReceta("Salsa");
    await consulta(
      "insert into control_de_lote (empresa_id, articulo_id, modo) values ($1, $2, 'LOTE_Y_VENCIMIENTO')",
      [mundo.empresa, prepizza.articulo],
    );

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

  /** Abre la orden y confirma «Producir igual» si no hay harina; termina en la ficha. */
  const abrirLaOrden = async () => {
    await pagina.getByRole("button", { name: "Abrir orden" }).click();
    const igual = pagina.getByRole("button", { name: "Producir igual" });
    const ficha = pagina.getByRole("heading", { name: /Orden \d/ });
    await igual.or(ficha).first().waitFor({ timeout: 30_000 });
    if (await igual.isVisible()) await igual.click();
    await ficha.first().waitFor({ timeout: 30_000 });
  };

  it("un producto con vencimiento: la fecha que se carga llega y la orden queda abierta con ella", async () => {
    await ir("/catalogo/produccion/nueva");
    await pagina.getByLabel("Producto").selectOption(prepizza.producto);
    await pagina.getByLabel("Cantidad a producir").fill("2");
    await pagina.getByLabel("Vence").fill("2099-03-01");
    await abrirLaOrden();
    expect(
      await consulta(
        "select fecha_de_vencimiento::text as vence from lote where articulo_id = $1 and not es_sin_asignar",
        [prepizza.articulo],
      ),
    ).toEqual([{ vence: "2099-03-01" }]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("«¿Cuánto queda de…?»: con 8 en los registros, contar 1 y producir 3 deja 4 (no 11) y no queda pendiente", async () => {
    await ir("/stock/movimientos/entrada");
    await pagina.getByLabel("Depósitos").selectOption(depositoDeVenta);
    await pagina.getByLabel("Artículo").selectOption(salsa.articulo);
    await pagina.getByLabel("Cantidad").fill("8");
    await pagina.getByRole("button", { name: "Registrar" }).click();
    await pagina.waitForURL((url) => url.pathname === "/stock/movimientos");

    await ir("/catalogo/produccion/nueva");
    await pagina.getByLabel("Producto").selectOption(salsa.producto);
    await pagina.getByLabel("¿Cuánto queda de Salsa?").fill("1");
    await pagina.getByLabel("Cantidad a producir").fill("3");
    await abrirLaOrden();
    expect(
      await consulta(
        "select existencia::text as existencia from saldo_de_stock where articulo_id = $1 and deposito_id = $2",
        [salsa.articulo, depositoDeVenta],
      ),
    ).toEqual([{ existencia: "4.0000" }]);
    expect(vigilante.tomar()).toEqual([]);
  });
});
