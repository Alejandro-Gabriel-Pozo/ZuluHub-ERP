import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { precioDeBase, productoDeBase } from "../integracion/catalogo-apoyo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { abrirElMenuLateral } from "./apoyo/menu";
import { abrirElServicioDelSalon } from "./apoyo/servicio-abierto";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * SAL-A y SAL-B: el mapa del salón y la ficha de la mesa de punta a punta en la app REAL construida, con un navegador real y una base real: el menú ofrece «Salón», el mapa lista la mesa «Libre», su ficha deja tomar
 * el pedido (un doble toque es una sola cuenta), agregar un producto con la hoja de la venta rápida, pasar un plato a «Sale después», quitarlo sin motivo y liberar la mesa. Lo que esta prueba ve y las de componentes no: las acciones
 * de servidor (la sucursal, el permiso y el precio los pone el servidor), la recarga que sigue a cada una y que ningún componente rompa en el navegador (un `Boton` sin `"use client"`, React #441).
 */
const base = inject("baseDePruebas");
const DESDE = "2026-01-01T00:00:00.000Z";
const CELULAR = { width: 390, height: 844 } as const;

describe.skipIf(base === null)("recorrido del salón: del mapa a la mesa", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;

  const ir = async (ruta: string) => {
    const respuesta = await pagina.goto(`${mundo.url}${ruta}`);
    await pagina.waitForLoadState("networkidle");
    return respuesta;
  };
  const contar = async (consulta: string, parametros: unknown[] = []) =>
    Number((await mundo.mundo.dueno.query<{ n: string }>(consulta, parametros)).rows[0]?.n);

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulos: ["facturacion", "catalogo", "caja", "ventas", "comandas", "salon"],
      perillas: { salon: { tipo: "INTERRUPTOR", encendida: true } },
      activarModulosEnDesarrollo: true,
    });
    const medialuna = await productoDeBase(mundo.mundo.dueno, mundo.empresa, {
      nombre: "Medialuna",
    });
    const cafe = await productoDeBase(mundo.mundo.dueno, mundo.empresa, { nombre: "Café" });
    await precioDeBase(mundo.mundo.dueno, {
      empresa: mundo.empresa,
      producto: cafe,
      precio: "500.00",
      desde: DESDE,
    });
    await precioDeBase(mundo.mundo.dueno, {
      empresa: mundo.empresa,
      producto: medialuna,
      precio: "800.00",
      desde: DESDE,
    });
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
    contexto = await navegador.newContext({ ignoreHTTPSErrors: true, viewport: CELULAR });
    await contexto.addCookies([...mundo.cookies]);
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
    await abrirElServicioDelSalon(pagina, mundo.url);
  });
  afterAll(async () => {
    await navegador?.close();
    await mundo?.cerrar();
  });

  it("se carga una mesa y el mapa la muestra «Libre»; «Salón» está en el menú; los filtros funcionan", async () => {
    await ir("/salon/mesas/nueva");
    await pagina.getByLabel("Número", { exact: true }).fill("7");
    await pagina.getByLabel(/^Columna/).fill("3");
    await pagina.getByLabel(/^Fila/).fill("2");
    await pagina.getByLabel(/^Sillas/).fill("4");
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await pagina.waitForURL("**/salon/mesas");

    const respuesta = await ir("/salon");
    expect(respuesta?.status()).toBe(200);
    expect(await pagina.locator('a[href="/salon"]').count()).toBeGreaterThan(0);
    const mesa = pagina.getByRole("link", { name: "Mesa 7" });
    await mesa.waitFor();
    await pagina.getByRole("list", { name: "Mesas" }).getByText("Libre", { exact: true }).waitFor();
    await pagina.getByRole("link", { name: "Ocupadas" }).click();
    await pagina.waitForURL("**/salon?filtro=OCUPADAS");
    expect(await pagina.getByRole("link", { name: "Mesa 7" }).count()).toBe(0);
    await pagina.getByRole("link", { name: "Ocupadas" }).click();
    await pagina.waitForURL("**/salon");
    await pagina.getByRole("link", { name: "Mesa 7" }).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("desde el menú se llega al salón; el plano muestra la mesa en su lugar, gira con «Orientación», se recuerda al recargar y tocar la mesa lleva a su ficha", async () => {
    await ir("/ventas/venta-rapida");
    const entrada = (await abrirElMenuLateral(pagina)).locator('a[href="/salon"]');
    await entrada.waitFor({ state: "attached" });
    // Las entradas del área cuelgan de un desplegable: el clic va directo al enlace, que es lo que haría el toque.
    await entrada.dispatchEvent("click");
    await pagina.waitForURL(/\/salon$/);
    await pagina.waitForLoadState("networkidle");

    const plano = pagina.getByRole("list", { name: "Plano", includeHidden: true });
    await plano.waitFor();
    const enElPlano = plano.getByRole("link", { name: "Mesa 7, Libre", includeHidden: true });
    await enElPlano.waitFor();
    // Para el lector de pantalla y el teclado el plano es solo visual: la tarjeta de la mesa es el único enlace con ese nombre.
    expect(await pagina.getByRole("link", { name: "Mesa 7" }).count()).toBe(1);
    expect(await enElPlano.getAttribute("tabindex")).toBe("-1");
    // Las medidas y el lugar del plano viajan como variables CSS en el atributo `style` (se leen del DOM, sin código en la página).
    const variable = (estilo: string | null, nombre: string): string =>
      new RegExp(`${nombre}:\\s*([0-9.]+)`).exec(estilo ?? "")?.[1] ?? "";
    const columnas = async () => variable(await plano.getAttribute("style"), "--columnas");
    const casilla = plano.locator("li", { hasText: "Mesa 7, Libre" });
    const izquierda = async () => variable(await casilla.getAttribute("style"), "--izquierda");
    expect(await columnas()).toBe("14");
    const antes = await izquierda();

    await pagina.getByRole("button", { name: "Desde la izquierda" }).click();
    await pagina.getByRole("button", { name: "Desde la izquierda", pressed: true }).waitFor();
    expect(await columnas()).toBe("9");
    expect(await izquierda()).not.toBe(antes);

    // Se recuerda en este dispositivo: al recargar sigue mirando desde la izquierda.
    await pagina.reload();
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: "Desde la izquierda", pressed: true }).waitFor();
    expect(await columnas()).toBe("9");

    // Tocar la mesa en el plano hace lo mismo que tocar su tarjeta: lleva a su ficha.
    await enElPlano.click();
    await pagina.waitForURL(/\/salon\/cuenta\/[0-9a-f-]{36}$/);
    await pagina.getByText("Mesa libre").waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
    // Deja el dispositivo como estaba para lo que sigue.
    await ir("/salon");
    await pagina.getByRole("button", { name: "Desde abajo" }).click();
    await pagina.getByRole("button", { name: "Desde abajo", pressed: true }).waitFor();
  });

  it("«Tomar pedido» con un doble toque deja una sola cuenta; se agrega, se pasa a «Sale después», se quita y se libera", async () => {
    await ir("/salon");
    await pagina.getByRole("link", { name: "Mesa 7" }).click();
    await pagina.waitForURL(/\/salon\/cuenta\/[0-9a-f-]{36}$/);
    await pagina.getByText("Mesa libre").waitFor();
    await pagina.getByLabel("Comensales", { exact: true }).fill("2");
    const tomar = pagina.getByRole("button", { name: "Tomar pedido" });
    await tomar.dblclick();
    await pagina.getByText("La mesa no tiene pedido").waitFor();
    expect(
      await contar("select count(*)::text as n from cuenta_consumo where empresa_id = $1", [
        mundo.empresa,
      ]),
    ).toBe(1);

    // Agregar con la hoja de la venta rápida.
    await pagina.getByRole("button", { name: /^Medialuna/ }).click();
    await pagina.getByRole("button", { name: /^Agregar( ·|$)/ }).click();
    await pagina.getByRole("heading", { name: "Para enviar" }).waitFor();
    await pagina.getByText("1 × Medialuna").waitFor();
    await pagina.locator("p", { hasText: "Total" }).getByText("$ 800,00").waitFor();
    expect(
      await contar(
        "select count(*)::text as n from linea_cuenta where empresa_id = $1 and estado = 'VIGENTE'",
        [mundo.empresa],
      ),
    ).toBe(1);

    // «Sale después»: pasa al grupo de los que esperan.
    await pagina.getByRole("button", { name: /^Sale ahora/ }).click();
    await pagina.getByRole("heading", { name: "Esperan para después" }).waitFor();
    expect(await pagina.getByRole("heading", { name: "Para enviar" }).count()).toBe(0);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

    // Quitar sin motivo; la línea queda anulada (no se borra) y la mesa se puede liberar.
    await pagina.getByRole("button", { name: "Quitar" }).click();
    await pagina.getByText("La mesa no tiene pedido").waitFor();
    expect(
      await contar(
        "select count(*)::text as n from linea_cuenta where empresa_id = $1 and estado = 'ANULADA' and motivo_de_anulacion = 'SIN_ENVIAR'",
        [mundo.empresa],
      ),
    ).toBe(1);
    await pagina.getByRole("button", { name: "Liberar mesa" }).click();
    await pagina.getByText("Mesa libre").waitFor();
    expect(
      await contar(
        "select count(*)::text as n from cuenta_consumo where empresa_id = $1 and estado = 'ABIERTA'",
        [mundo.empresa],
      ),
    ).toBe(0);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("«Enviar a cocina» imprime la comanda UNA vez aunque se toque dos veces y deja un envío; anular lo enviado pide motivo, avisa a cocina y no borra la línea", async () => {
    // Una impresora de comandas (sin ella el envío se hace igual, pero no hay papel que mirar).
    await ir("/salon/impresoras/nueva");
    await pagina.getByLabel("Nombre", { exact: true }).fill("Cocina");
    await pagina.getByLabel("Para qué sirve").selectOption("COMANDA");
    await pagina.getByLabel("Papel").selectOption("80");
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await pagina.waitForURL(`${mundo.url}/salon/impresoras`);
    // `window.print` es un espía: anota la hoja del momento y no abre nada.
    await pagina.addInitScript(
      `window.__impresiones = []; window.print = () => { window.__impresiones.push(document.querySelector("[data-papel]")?.textContent ?? ""); };`,
    );
    const impresiones = () => pagina.evaluate<string[]>("window.__impresiones");
    const filas = async (tabla: string) =>
      contar(`select count(*)::text as n from ${tabla} where empresa_id = $1`, [mundo.empresa]);

    await ir("/salon");
    await pagina.getByRole("link", { name: "Mesa 7" }).click();
    await pagina.waitForURL(/\/salon\/cuenta\/[0-9a-f-]{36}$/);
    await pagina.getByLabel("Comensales", { exact: true }).fill("2");
    await pagina.getByRole("button", { name: "Tomar pedido" }).click();
    await pagina.getByText("La mesa no tiene pedido").waitFor();
    await pagina.getByRole("button", { name: /^Medialuna/ }).click();
    await pagina.getByLabel("Nota para la cocina", { exact: true }).fill("sin cebolla");
    await pagina.getByRole("button", { name: /^Agregar( ·|$)/ }).click();
    await pagina.getByRole("heading", { name: "Para enviar" }).waitFor();
    // La nota queda en el plato (editable mientras no se envió).
    expect(await pagina.getByLabel("Nota para la cocina", { exact: true }).inputValue()).toBe(
      "sin cebolla",
    );

    // Con el plato sin enviar, junto a «Cobrar» apagado se lee qué hacer (DEC-SAL-017).
    const sinEnviar = pagina.getByText(
      "Hay productos sin enviar. Envialos o sacalos para poder cobrar.",
    );
    await sinEnviar.waitFor();
    expect(await pagina.getByRole("button", { name: "Cobrar" }).isDisabled()).toBe(true);

    // Doble toque en «Enviar a cocina»: un solo envío y un solo diálogo de impresión.
    await pagina.getByRole("button", { name: "Enviar a cocina" }).dblclick();
    await pagina.getByText("Impresa").waitFor();
    await sinEnviar.waitFor({ state: "detached" });
    expect(await filas("envio_de_comanda")).toBe(1);
    expect(await filas("trabajo_de_impresion")).toBe(1);
    expect(await impresiones()).toHaveLength(1);
    // La comanda impresa lleva la nota bajo el plato y la foto del envío la guarda.
    expect((await impresiones())[0]).toContain("sin cebolla");
    expect(
      await contar(
        "select count(*)::text as n from renglon_de_envio where empresa_id = $1 and nota = 'sin cebolla'",
        [mundo.empresa],
      ),
    ).toBe(1);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

    // Anular lo enviado: sin motivo no se puede; con motivo queda el aviso y la línea anulada (no se borra).
    await pagina.reload();
    await pagina.getByRole("heading", { name: "Enviadas" }).waitFor();
    await pagina.getByRole("button", { name: "Anular" }).click();
    const hoja = pagina.getByRole("dialog");
    expect(await hoja.getByRole("button", { name: "Anular" }).isDisabled()).toBe(true);
    await hoja.getByLabel("Motivo", { exact: true }).fill("Se cayó al piso");
    await hoja.getByRole("radio", { name: "Se perdió o se consumió" }).check();
    await hoja.getByRole("button", { name: "Anular" }).click();
    await pagina.getByText("Impresa").waitFor();
    expect(await filas("aviso_de_anulacion")).toBe(1);
    expect(
      await contar(
        "select count(*)::text as n from linea_cuenta where empresa_id = $1 and estado = 'ANULADA'",
        [mundo.empresa],
      ),
    ).toBeGreaterThanOrEqual(1);
    // Recargar reinició el espía: lo que cuenta ahora es solo el aviso de anulación, UN diálogo.
    expect(await impresiones()).toHaveLength(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("REFRESCO: la hoja de producto abierta justo cuando llega el refresco del salón no se cierra ni pierde lo escrito en ella", async () => {
    await ir("/salon/mesas/nueva");
    await pagina.getByLabel("Número", { exact: true }).fill("8");
    await pagina.getByLabel(/^Columna/).fill("5");
    await pagina.getByLabel(/^Fila/).fill("2");
    await pagina.getByLabel(/^Sillas/).fill("4");
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await pagina.waitForURL("**/salon/mesas");
    await ir("/salon");
    await pagina.getByRole("link", { name: "Mesa 8" }).click();
    await pagina.waitForURL(/\/salon\/cuenta\/[0-9a-f-]{36}$/);
    await pagina.getByLabel("Comensales", { exact: true }).fill("2");
    await pagina.getByRole("button", { name: "Tomar pedido" }).click();
    await pagina.getByText("La mesa no tiene pedido").waitFor();

    // El refresco que sigue a «Agregar» se demora: da el tiempo de abrir la hoja ANTES de que llegue (lo que en un servidor lento pasa solo).
    let demorar = false;
    let liberarRefresco: () => void = () => undefined;
    const refrescoLiberado = new Promise<void>((resolver) => {
      liberarRefresco = resolver;
    });
    await pagina.route("**/*", async (ruta) => {
      if (demorar && ruta.request().headers()["rsc"] === "1") {
        demorar = false;
        await refrescoLiberado;
      }
      await ruta.continue();
    });
    demorar = true;
    await pagina.getByRole("button", { name: /^Medialuna/ }).click();
    await pagina.getByRole("button", { name: /^Agregar( ·|$)/ }).click();
    // Pasó el bloqueo de doble toque tras cerrar la hoja: se abre la hoja de nuevo, con una nota escrita, mientras el refresco sigue en camino.
    await pagina.waitForTimeout(700);
    await pagina.getByRole("button", { name: /^Medialuna/ }).click();
    const nota = pagina.getByRole("dialog").getByLabel("Nota para la cocina", { exact: true });
    await nota.fill("sin cebolla");
    liberarRefresco();
    // El refresco llega: la mesa ya muestra el plato agregado, y la hoja sigue abierta con lo escrito.
    await pagina.getByText("1 × Medialuna").waitFor({ state: "attached" });
    await pagina.waitForLoadState("networkidle");
    expect(await pagina.getByRole("dialog").isVisible()).toBe(true);
    expect(await nota.inputValue()).toBe("sin cebolla");
    await pagina.unroute("**/*");
    expect(vigilante.tomar()).toEqual([]);
  });

  it("un producto distinto tocado apenas termina de agregar el anterior abre su hoja (no se pierde el toque) y no agrega nada solo", async () => {
    await ir("/salon");
    await pagina.getByRole("link", { name: "Mesa 8" }).click();
    await pagina.waitForURL(/\/salon\/cuenta\/[0-9a-f-]{36}$/);
    await pagina.getByRole("button", { name: /^Medialuna/ }).click();
    await pagina.getByRole("button", { name: /^Agregar( ·|$)/ }).click();
    // Sin esperar: el botón del producto se habilita en cuanto vuelve el pedido, antes de que pasen los 500 ms de la guarda del doble toque.
    await pagina.getByRole("button", { name: /^Café/ }).click();
    await pagina.getByRole("dialog", { name: "Café" }).waitFor({ timeout: 5_000 });
    await pagina.getByText("1 × Medialuna").waitFor({ state: "attached" });
    // El toque solo abrió la hoja: nada se agregó (no hay una línea «1 × Café» en la mesa).
    expect(await pagina.getByText("1 × Café").count()).toBe(0);
  });

  it("cambiada la cuenta de la mesa 8 a la 9, «Cerrar servicio» nombra la 9 (donde está) y no la 8", async () => {
    await ir("/salon/mesas/nueva");
    await pagina.getByLabel("Número", { exact: true }).fill("9");
    await pagina.getByLabel(/^Columna/).fill("7");
    await pagina.getByLabel(/^Fila/).fill("2");
    await pagina.getByLabel(/^Sillas/).fill("4");
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await pagina.waitForURL("**/salon/mesas");
    await ir("/salon");
    await pagina.getByRole("link", { name: "Mesa 8" }).click();
    await pagina.waitForURL(/\/salon\/cuenta\/[0-9a-f-]{36}$/);
    await pagina.getByRole("button", { name: "Cambiar de mesa" }).click();
    await pagina
      .getByRole("dialog")
      .getByRole("button", { name: /Mesa 9/ })
      .click();
    await expect
      .poll(() =>
        contar(
          "select count(*)::text as n from cuenta_consumo c join mesa m on m.id = c.ancla_id where c.empresa_id = $1 and c.estado = 'ABIERTA' and m.numero = 9",
          [mundo.empresa],
        ),
      )
      .toBe(1);
    for (const ancho of [390, 1280]) {
      await pagina.setViewportSize({ width: ancho, height: 844 });
      await ir("/salon");
      await pagina.getByRole("button", { name: "Cerrar servicio" }).click();
      const aviso = pagina.getByRole("alert").filter({ hasText: "Mesas con cuenta abierta" });
      await aviso
        .getByRole("listitem")
        .filter({ hasText: /^Mesa 9$/ })
        .waitFor();
      expect(
        await aviso
          .getByRole("listitem")
          .filter({ hasText: /^Mesa 8$/ })
          .count(),
      ).toBe(0);
    }
    await pagina.setViewportSize(CELULAR);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("una mesa que no existe o un id mal formado dan el genérico, sin romper la página", async () => {
    for (const id of ["11111111-1111-4111-8111-111111111111", "no-es-un-id"]) {
      const respuesta = await ir(`/salon/cuenta/${id}`);
      expect(respuesta?.status()).toBe(200);
      await pagina.getByText("Esta acción no está permitida").first().waitFor();
    }
    vigilante.tomar();
  });
});
