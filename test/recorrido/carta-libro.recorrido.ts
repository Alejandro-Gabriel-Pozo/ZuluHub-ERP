import { desbordeHorizontal } from "./apoyo/ancho";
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
 * página se vuelve libro (portada, índice numerado, una página por sección), también con movimiento reducido o con el script y el servidor lentos:
 * no hay reserva automática (DEC-CAT-027, dueño 03/12/2026). Sin botones para cambiar (el dueño quitó «Letra» y «Ver como lista» el 01/12/2026, DEC-CAT-016).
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
          "insert into seccion_de_vidriera (empresa_id, nombre, nombre_clave, orden, activa) values ($1, $2, lower($2), $3, true) returning id",
          [mundo.empresa, seccion, orden],
        )
      ).rows[0]?.id as string;
      orden += 1;
      await dueno.query("update producto set seccion_de_vidriera_id = $2 where id = $1", [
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
    await dueno.query("update vidriera_publica set modelo = 'LIBRO' where id = $1", [carta.id]);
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
    await pagina.getByText("Deslizá para ver el menú").waitFor();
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
    await pagina.getByText("Deslizá para ver el menú").waitFor();
    expect(await pagina.locator('[data-redes="no"]').count()).toBe(1);
    expect(await desbordeHorizontal(pagina)).toBeLessThanOrEqual(0);
    await ctx.close();
  });

  it("con movimiento reducido igual se vuelve libro (sin reserva automática, DEC-CAT-027)", async () => {
    const ctx = await contexto({ reducedMotion: "reduce" });
    const pagina = await ctx.newPage();
    await pagina.goto(direccion());
    await pagina.getByText("Deslizá para ver el menú").waitFor();
    await pagina.locator('[data-pagina-actual="portada"]').waitFor();
    expect(await pagina.getByRole("button", { name: /Ver como/ }).count()).toBe(0);
    await ctx.close();
  });

  it("con el script tardío (más de 2,5 s) y el servidor lento (HTML 3 s), igual se vuelve libro: no hay corte por tiempo (DEC-CAT-027)", async () => {
    const ctx = await contexto();
    await ctx.route(/\/_next\/static\/.*\.js/, async (ruta) => {
      await new Promise((r) => setTimeout(r, 3000));
      await ruta.continue();
    });
    const pagina = await ctx.newPage();
    await pagina.route(
      (url) => url.pathname === `/${codigo}`,
      async (ruta) => {
        await new Promise((r) => setTimeout(r, 3000));
        await ruta.continue();
      },
    );
    await pagina.goto(direccion(), { timeout: 40_000 });
    await pagina.getByText("Deslizá para ver el menú").waitFor({ timeout: 40_000 });
    await pagina.locator('[data-pagina-actual="portada"]').waitFor();
    await ctx.close();
  });
});
