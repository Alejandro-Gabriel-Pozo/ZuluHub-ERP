import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { precioDeBase, productoDeBase } from "../integracion/catalogo-apoyo";
import { cartaDeBase } from "../integracion/carta-publica-apoyo";
import { crearDominio } from "../integracion/marcas-apoyo";
import { levantarFachadaHttps, type FachadaHttps } from "./apoyo/fachada-https";
import { armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";

/**
 * EL LIBRO DE LA CARTA (L1+L2a), de punta a punta en la app REAL construida y en Chromium: con la perilla `vidriera_modelo_libro`
 * ENCENDIDA y la carta guardada como Libro, el HTML del servidor sigue siendo la Lista (se lee sin JavaScript) y, ya hidratada, la
 * página se vuelve libro (portada, índice numerado, una página por sección). Con movimiento reducido o con el script tardío
 * (más de 2,5 s desde la primera pintura; un servidor en frío no cuenta) se queda en Lista, sin que nada se mueva y sin botones para cambiar (el dueño quitó «Letra» y «Ver como lista» el 01/12/2026, DEC-CAT-016).
 * Lo que no cambia (perilla apagada = Lista de hoy) lo prueba `carta-modelo-de-la-carta.recorrido.ts`.
 */
const base = inject("baseDePruebas");
const HOST_COMPARTIDO = "carta.libro.localhost";

describe.skipIf(base === null)("recorrido del Libro de la carta", () => {
  let mundo: MundoDelRecorrido;
  let fachada: FachadaHttps;
  let navegador: Browser;
  let codigo: string;

  const direccion = () => `https://${HOST_COMPARTIDO}:${fachada.puerto}/${codigo}`;
  const contexto = (opciones: Parameters<Browser["newContext"]>[0] = {}) =>
    navegador.newContext({
      ignoreHTTPSErrors: true,
      viewport: { width: 390, height: 780 },
      ...opciones,
    });

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "vidriera"],
      perillas: {
        vidriera_por_qr: { tipo: "INTERRUPTOR", encendida: true },
        vidriera_modelo_libro: { tipo: "INTERRUPTOR", encendida: true },
      },
      activarModulosEnDesarrollo: true,
    });
    const dueno = mundo.mundo.dueno;
    await crearDominio(dueno, mundo.mundo.marcaA, {
      host: HOST_COMPARTIDO,
      superficie: "CARTA",
      canonico: true,
    });
    fachada = await levantarFachadaHttps(HOST_COMPARTIDO, mundo.app.puerto);
    const sucursal = (
      await dueno.query<{ id: string }>(
        "select id from sucursal where empresa_id = $1 order by id limit 1",
        [mundo.empresa],
      )
    ).rows[0]?.id as string;
    let orden = 0;
    for (const [seccion, plato] of [
      ["Entradas", "Provoleta"],
      ["Platos", "Milanesa a la napolitana"],
      ["Postres", "Flan casero"],
    ] as const) {
      const producto = await productoDeBase(dueno, mundo.empresa, {
        nombre: plato,
        clase: "VENDIBLE",
      });
      const idDeSeccion = (
        await dueno.query<{ id: string }>(
          "insert into seccion_de_carta (empresa_id, nombre, nombre_clave, orden, activa) values ($1, $2, lower($2), $3, true) returning id",
          [mundo.empresa, seccion, orden],
        )
      ).rows[0]?.id as string;
      orden += 1;
      await dueno.query("update producto set seccion_de_carta_id = $2 where id = $1", [
        producto,
        idDeSeccion,
      ]);
      await precioDeBase(dueno, {
        empresa: mundo.empresa,
        producto,
        precio: "9500",
        desde: "2026-10-01T00:00:00Z",
      });
    }
    const carta = await cartaDeBase(dueno, mundo.empresa, sucursal, { nombre: "Parador del Lago" });
    codigo = carta.codigo;
    await dueno.query("update carta_publica set modelo = 'LIBRO' where id = $1", [carta.id]);
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
  });
  afterAll(async () => {
    await navegador?.close();
    await fachada?.cerrar();
    await mundo?.cerrar();
  });

  it("el HTML del servidor es la Lista (se lee sin JavaScript) aunque la carta sea Libro", async () => {
    const ctx = await contexto({ javaScriptEnabled: false });
    const pagina = await ctx.newPage();
    await pagina.goto(direccion());
    expect(await pagina.getByText("Milanesa a la napolitana").first().isVisible()).toBe(true);
    expect(await pagina.getByRole("navigation").count()).toBeGreaterThan(0);
    expect(await pagina.getByRole("button", { name: "Siguiente" }).count()).toBe(0);
    await ctx.close();
  });

  it("hidratada, la carta se vuelve libro: portada, índice numerado y secciones, con teclado, #slug, sin controles manuales y sin guardar nada", async () => {
    const ctx = await contexto();
    const pagina = await ctx.newPage();
    await pagina.goto(direccion());
    await pagina.getByText("Desliza para ver el menú").waitFor();
    await pagina.locator('[data-pagina-actual="portada"]').waitFor();
    // La maqueta v4: nada de «Letra» ni de «Ver como lista»; las flechas y el botón ÍNDICE están.
    expect(await pagina.getByRole("button", { name: /^Letra|Ver como/ }).count()).toBe(0);
    expect(await pagina.getByRole("button", { name: "Anterior" }).isDisabled()).toBe(true);
    await pagina.getByRole("button", { name: "Siguiente" }).click();
    await pagina.getByRole("heading", { name: "Menú" }).waitFor();
    expect(await pagina.getByRole("status").textContent()).toBe("2 / 5");
    await pagina.getByRole("link", { name: /^02 Platos/ }).click();
    await pagina.getByLabel("Sección 2 de 3").waitFor();
    await pagina.locator("#platos:focus").waitFor();
    await pagina.keyboard.press("ArrowRight");
    await pagina.getByLabel("Sección 3 de 3").waitFor();
    expect(await pagina.getByRole("button", { name: "Siguiente" }).isDisabled()).toBe(true);
    await pagina.keyboard.press("ArrowLeft");
    await pagina.getByLabel("Sección 2 de 3").waitFor();
    // La sección de otra página no se puede tocar ni enfocar (la página fuera de foco es inerte).
    const paginas = pagina.locator('[data-pagina="seccion"]');
    expect(await paginas.nth(1).getAttribute("inert")).toBeNull();
    expect(await paginas.nth(2).getAttribute("inert")).not.toBeNull();
    // Un enlace directo con `#postres` abre esa sección y deja el foco en su título.
    await pagina.goto(`${direccion()}#postres`);
    await pagina.reload();
    await pagina.getByLabel("Sección 3 de 3").waitFor();
    await pagina.locator("#postres:focus").waitFor();
    expect(await pagina.evaluate("window.localStorage.length + document.cookie.length")).toBe(0);
    await ctx.close();
  });

  it("sin redes cargadas no hay fila de íconos y en ninguna página hay desplazamiento horizontal", async () => {
    const ctx = await contexto();
    const pagina = await ctx.newPage();
    await pagina.goto(direccion());
    await pagina.getByText("Desliza para ver el menú").waitFor();
    expect(await pagina.locator('[data-redes="no"]').count()).toBe(1);
    expect(await pagina.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(
      true,
    );
    await ctx.close();
  });

  it("con movimiento reducido se queda en Lista, sin ningún botón para cambiar", async () => {
    const ctx = await contexto({ reducedMotion: "reduce" });
    const pagina = await ctx.newPage();
    await pagina.goto(direccion());
    await pagina.getByText("Milanesa a la napolitana").first().waitFor();
    // Se espera a que la página termine de cargar sus scripts: si el Libro se fuera a montar, ya lo habría hecho.
    await pagina.waitForLoadState("load");
    await pagina.waitForTimeout(1500);
    expect(await pagina.getByRole("button", { name: "Anterior" }).count()).toBe(0);
    expect(await pagina.getByRole("button", { name: /Ver como/ }).count()).toBe(0);
    expect(await pagina.locator("[data-pagina-actual]").count()).toBe(0);
    expect(await pagina.getByText("Milanesa a la napolitana").first().isVisible()).toBe(true);
    await ctx.close();
  });

  it("con el script tardío (más de 2,5 s) no cambia el diseño: queda la Lista y nada se mueve", async () => {
    const ctx = await contexto();
    await ctx.addInitScript(`
      window.__cls = 0;
      new PerformanceObserver((lista) => {
        for (const e of lista.getEntries()) if (!e.hadRecentInput) window.__cls += e.value;
      }).observe({ type: "layout-shift", buffered: true });
    `);
    await ctx.route(/\/_next\/static\/.*\.js/, async (ruta) => {
      await new Promise((r) => setTimeout(r, 3000));
      await ruta.continue();
    });
    const pagina = await ctx.newPage();
    await pagina.goto(direccion(), { waitUntil: "commit" });
    await pagina.getByText("Milanesa a la napolitana").first().waitFor();
    // Los scripts llegan después de los 2,5 s: se espera a que corran y a que la página termine de hidratar.
    await pagina.waitForLoadState("load", { timeout: 30_000 });
    await pagina.waitForTimeout(2000);
    expect(await pagina.getByRole("button", { name: "Anterior" }).count()).toBe(0);
    expect(await pagina.locator("[data-pagina-actual]").count()).toBe(0);
    expect(await pagina.evaluate("window.__cls")).toBe(0);
    await ctx.close();
  });

  it("con el servidor en frío (el HTML tarda 3 s) pero pintando rápido, igual se vuelve libro: se cuenta desde la primera pintura", async () => {
    const ctx = await contexto();
    const pagina = await ctx.newPage();
    // El servidor en frío: el HTML tarda 3 s en llegar, así que al hidratar el reloj de la navegación ya pasó los 2,5 s; lo que cuenta es lo que la Lista lleva a la vista.
    await pagina.route(
      (url) => url.pathname === `/${codigo}`,
      async (ruta) => {
        await new Promise((r) => setTimeout(r, 3000));
        await ruta.continue();
      },
    );
    // Los scripts llegan «enseguida de pintar»: se sueltan recién cuando el navegador ya registró la primera pintura. Sin esto la prueba dependía de una carrera del navegador (si el script
    // hidrataba antes de que la primera pintura quedara registrada, el producto, como se aprobó, cuenta desde el inicio de la navegación y la carta se quedaba en Lista).
    await pagina.route(/\/_next\/static\/.*\.js/, async (ruta) => {
      await pagina.waitForFunction(
        () => performance.getEntriesByName("first-contentful-paint").length > 0,
        undefined,
        { timeout: 25_000 },
      );
      await ruta.continue();
    });
    await pagina.goto(direccion(), { timeout: 30_000 });
    await pagina.getByText("Desliza para ver el menú").waitFor({ timeout: 30_000 });
    await pagina.locator('[data-pagina-actual="portada"]').waitFor();
    await ctx.close();
  });

  it("con la hidratación ANTES de que se registre la primera pintura (servidor lento: el HTML tarda 3 s), igual se vuelve libro: la Lista todavía no estuvo a la vista", async () => {
    const ctx = await contexto();
    // Se simula lo que a veces pasa solo: el script hidrata y el navegador todavía no tiene la entrada de la primera pintura (el navegador SÍ sabe medirla).
    await ctx.addInitScript(`
      const original = performance.getEntriesByName.bind(performance);
      performance.getEntriesByName = (nombre, ...resto) =>
        nombre === "first-contentful-paint" ? [] : original(nombre, ...resto);
    `);
    const pagina = await ctx.newPage();
    await pagina.route(
      (url) => url.pathname === `/${codigo}`,
      async (ruta) => {
        await new Promise((r) => setTimeout(r, 3000));
        await ruta.continue();
      },
    );
    await pagina.goto(direccion(), { timeout: 30_000 });
    await pagina.getByText("Desliza para ver el menú").waitFor({ timeout: 30_000 });
    await pagina.locator('[data-pagina-actual="portada"]').waitFor();
    await ctx.close();
  });

  it("con un navegador que NO sabe medir la pintura y el servidor lento (HTML 3 s), se queda en Lista: ante la duda, como antes", async () => {
    const ctx = await contexto();
    await ctx.addInitScript(`
      const original = performance.getEntriesByName.bind(performance);
      performance.getEntriesByName = (nombre, ...resto) =>
        nombre === "first-contentful-paint" ? [] : original(nombre, ...resto);
      Object.defineProperty(PerformanceObserver, "supportedEntryTypes", { get: () => ["navigation"] });
    `);
    const pagina = await ctx.newPage();
    await pagina.route(
      (url) => url.pathname === `/${codigo}`,
      async (ruta) => {
        await new Promise((r) => setTimeout(r, 3000));
        await ruta.continue();
      },
    );
    await pagina.goto(direccion(), { timeout: 30_000 });
    await pagina.getByText("Milanesa a la napolitana").first().waitFor();
    // Se espera a que la página termine de cargar sus scripts: si el Libro se fuera a montar, ya lo habría hecho.
    await pagina.waitForLoadState("load");
    await pagina.waitForTimeout(1500);
    expect(await pagina.locator("[data-pagina-actual]").count()).toBe(0);
    expect(await pagina.getByRole("button", { name: "Anterior" }).count()).toBe(0);
    await ctx.close();
  });
});
