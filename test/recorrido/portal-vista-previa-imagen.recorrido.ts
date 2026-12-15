import { chromium, type Browser, type Locator, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { cartaDeBase, cuentaDeImagenDeBase } from "../integracion/carta-publica-apoyo";
import { armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import {
  levantarProveedorDeImagenesSimulado,
  type ProveedorDeImagenesSimulado,
} from "./apoyo/proveedor-de-imagenes-simulado";

/**
 * LA VISTA PREVIA DEL PORTAL (pantalla «Portal», variante B) con la CSP REAL de la app (`img-src 'self' data:`, `style-src` sin `unsafe-inline`), en Chromium y con la base real. Previene: la vista previa rota que el dueño
 * vio el 03/12/2026: la imagen ESCRITA (de Cloudinary) la bloquea la CSP y el lienzo colapsaba a 8 rem, y la posición de las zonas, escrita como `style=`, también la bloquea y las zonas quedaban amontonadas arriba a la
 * izquierda. Ahora la imagen GUARDADA viene por la ruta propia `/catalogo/portal/imagen/<versión>.webp` (el servidor la trae del proveedor: simulado en 127.0.0.1, con la guarda de red y el traedor REALES) y las
 * zonas se posicionan por CSSOM. La ruta pide sesión, solo sirve la versión guardada y no cuesta un viaje más al proveedor por lo que no se sirve.
 */
const base = inject("baseDePruebas");
const IMAGEN = "/demo/image/upload/c_limit,w_1600,h_1600,f_webp,q_80/v1700000000/portal/fondo.jpg";
const DIRECCION = "https://res.cloudinary.com/demo/image/upload/v1700000000/portal/fondo.jpg";

describe.skipIf(base === null)("recorrido de la vista previa del portal con la CSP real", () => {
  let proveedor: ProveedorDeImagenesSimulado;
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let pagina: Page;
  const bloqueos: string[] = [];

  beforeAll(async () => {
    if (base === null) return;
    proveedor = await levantarProveedorDeImagenesSimulado();
    proveedor.servir(IMAGEN);
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "vidriera"],
      perillas: { vidriera_por_qr: { tipo: "INTERRUPTOR", encendida: true } },
      activarModulosEnDesarrollo: true,
      proveedorDeImagenes: proveedor.puerto,
    });
    const dueno = mundo.mundo.dueno;
    const persona = (
      await dueno.query<{ persona_id: string }>(
        "select persona_id from membresia where empresa_id = $1 limit 1",
        [mundo.empresa],
      )
    ).rows[0]?.persona_id as string;
    await cuentaDeImagenDeBase(dueno, mundo.empresa, persona, "demo");
    const primera = (
      await dueno.query<{ id: string }>("select id from sucursal where empresa_id = $1 limit 1", [
        mundo.empresa,
      ])
    ).rows[0]?.id as string;
    const sucursales = [primera];
    for (const nombre of ["Las Ñires", "Veranador"]) {
      sucursales.push(
        (
          await dueno.query<{ id: string }>(
            "insert into sucursal (empresa_id, nombre) values ($1, $2) returning id",
            [mundo.empresa, nombre],
          )
        ).rows[0]?.id as string,
      );
    }
    for (const [i, id] of sucursales.entries())
      await cartaDeBase(dueno, mundo.empresa, id, { nombre: `Carta ${String(i)}` });
    const portal = (
      await dueno.query<{ id: string }>(
        `insert into portal_de_empresa (empresa_id, codigo, variante, imagen_proveedor, imagen_cuenta, imagen_id_publico, imagen_version, imagen_extension)
         values ($1, 'CodigoDelPortalDeLaVista01', 'B', 'CLOUDINARY', 'demo', 'portal/fondo', '1700000000', 'jpg') returning id`,
        [mundo.empresa],
      )
    ).rows[0]?.id as string;
    for (const [i, id] of sucursales.entries()) {
      await dueno.query(
        "insert into portal_zona (portal_id, sucursal_id, empresa_id, x, y, ancho, alto, visible) values ($1, $2, $3, $4, 10, 20, 15, true)",
        [portal, id, mundo.empresa, 10 + i * 30],
      );
    }
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
    const contexto = await navegador.newContext({
      ignoreHTTPSErrors: true,
      viewport: { width: 1920, height: 1000 },
    });
    await contexto.addCookies([...mundo.cookies]);
    pagina = await contexto.newPage();
    pagina.on("console", (m) => {
      if (/violates the following Content Security Policy/.test(m.text())) bloqueos.push(m.text());
    });
  });
  afterAll(async () => {
    await navegador?.close();
    await mundo?.cerrar();
    await proveedor?.cerrar();
  });

  const vista = () => pagina.getByRole("region", { name: "Vista previa" });
  const caja = async (selector: string) => vista().locator(selector).first().boundingBox();

  it("con la imagen guardada la vista previa la dibuja por la ruta propia, sin violar la CSP, y las tres zonas quedan donde se marcaron (no amontonadas)", async () => {
    await pagina.goto(`${mundo.url}/catalogo/portal`);
    const imagen = vista().locator("img");
    await imagen.waitFor();
    expect(await imagen.getAttribute("src")).toBe("/catalogo/portal/imagen/1700000000.webp");
    await expect
      .poll(
        () =>
          pagina.evaluate(
            `(() => document.querySelector("section[aria-label='Vista previa'] img").naturalWidth)()`,
          ),
        { timeout: 15_000 },
      )
      .toBe(120);
    const lienzo = await caja("div:has(> img)");
    const zonas = await vista().locator("[data-pisada]").all();
    expect(zonas).toHaveLength(3);
    if (lienzo === null) throw new Error("sin lienzo");
    const izquierdas: number[] = [];
    for (const z of zonas) {
      const c = await z.boundingBox();
      expect(c).not.toBeNull();
      if (c === null) continue;
      izquierdas.push((c.x - lienzo.x) / lienzo.width);
      expect(c.width / lienzo.width).toBeCloseTo(0.2, 2);
    }
    expect(izquierdas[0]).toBeCloseTo(0.1, 2);
    expect(izquierdas[1]).toBeCloseTo(0.4, 2);
    expect(izquierdas[2]).toBeCloseTo(0.7, 2);
    // Solo salió UN viaje al proveedor, desde el servidor (nunca desde el navegador).
    expect(proveedor.pedidos.map((p) => p.ruta)).toEqual([IMAGEN]);
    expect(bloqueos).toEqual([]);
  });

  it("con una dirección escrita que todavía no se guardó no hay imagen y el lienzo queda en 16/9 (no colapsa); no sale ningún pedido más al proveedor", async () => {
    await pagina.goto(`${mundo.url}/catalogo/portal`);
    await vista().locator("img").waitFor();
    const antes = proveedor.pedidos.length;
    await pagina.getByLabel("Dirección de la imagen").fill(`${DIRECCION}?otra=1`);
    await expect.poll(() => vista().locator("img").count()).toBe(0);
    const lienzo = await caja("div:has(> [data-pisada])");
    expect(lienzo).not.toBeNull();
    if (lienzo !== null) expect(lienzo.width / lienzo.height).toBeCloseTo(16 / 9, 1);
    expect(proveedor.pedidos).toHaveLength(antes);
    expect(bloqueos).toEqual([]);
  });

  it("la ruta propia: con sesión sirve image/webp validada y guardada solo para ese navegador; versión que no es la guardada, 404 sin viaje al proveedor; sin sesión no se sirve", async () => {
    // Node no resuelve `*.localhost` (el navegador sí): se llega por 127.0.0.1 con el `Host` de la app y, si corresponde, la cookie de sesión.
    const direccion = new URL(mundo.url);
    const sesion = mundo.cookies.map((c) => `${c.name}=${c.value}`).join("; ");
    const pedir = async (ruta: string, conSesion = true) =>
      (await navegador.newContext({ ignoreHTTPSErrors: true })).request.get(
        `https://127.0.0.1:${direccion.port}${ruta}`,
        {
          headers: { host: direccion.host, ...(conSesion ? { cookie: sesion } : {}) },
          maxRedirects: 0,
        },
      );
    const r = await pedir("/catalogo/portal/imagen/1700000000.webp");
    expect(r.status()).toBe(200);
    expect(r.headers()["content-type"]).toBe("image/webp");
    expect(r.headers()["x-content-type-options"]).toBe("nosniff");
    // La puerta de la app deja todo lo suyo sin guardar en cachés compartidas: nunca `public`.
    expect(r.headers()["cache-control"]).not.toMatch(/public/);
    expect((await r.body()).subarray(0, 4).toString("latin1")).toBe("RIFF");
    const antes = proveedor.pedidos.length;
    for (const ruta of [
      "/catalogo/portal/imagen/1699999999.webp",
      "/catalogo/portal/imagen/1700000000",
      "/catalogo/portal/imagen/1700000000.png",
    ]) {
      const m = await pedir(ruta);
      expect(m.status(), ruta).toBe(404);
      expect(m.headers()["cache-control"], ruta).toBe("private, no-store");
    }
    expect(proveedor.pedidos).toHaveLength(antes);
    // Sin la cookie de sesión no se sirve la imagen (la puerta de la app pide entrar).
    const sinSesion = await pedir("/catalogo/portal/imagen/1700000000.webp", false);
    expect(sinSesion.status()).not.toBe(200);
    expect(sinSesion.headers()["content-type"] ?? "").not.toContain("image/webp");
    expect(proveedor.pedidos).toHaveLength(antes);
  });

  /**
   * Arrastrar zonas (dueño, 03/12/2026: «está muy bien»; arrastre apagado hasta que la imagen escrita esté guardada). Con el puntero REAL, la CSP real y la base real. El lienzo de la vista previa
   * y la zona (la `i`-ésima, en el orden de las sucursales) se miden en pantalla; lo que se arrastra tiene que verse en los mismos campos que escribe la persona.
   */
  const lienzo = async () => {
    const c = await vista().locator("div:has(> img)").first().boundingBox();
    if (c === null) throw new Error("sin lienzo");
    return c;
  };
  const zona = (i: number) => vista().locator("[data-pisada]").nth(i);
  /** Donde está la zona `i`: lo que dibuja la vista previa (izquierda, arriba, ancho y alto en % de la imagen, de su posición por CSSOM). */
  const enPorcentajes = (z: Locator): Promise<string> =>
    z.evaluate((e) => {
      const estilo = (e as unknown as { style: { getPropertyValue: (k: string) => string } }).style;
      return ["left", "top", "width", "height"]
        .map((k) => estilo.getPropertyValue(k).replace("%", ""))
        .join("|");
    });
  const valores = (i: number) => enPorcentajes(zona(i));
  const abrirConLaImagen = async () => {
    // La imagen de ejemplo es cuadrada y el lienzo ocupa todo el ancho: una pantalla alta para que las zonas queden a la vista del mouse.
    await pagina.setViewportSize({ width: 1920, height: 4600 });
    await pagina.goto(`${mundo.url}/catalogo/portal`);
    await vista().locator("img").waitFor();
    await zona(0).waitFor();
  };

  it("arrastrar con el mouse mueve la zona y la vista previa dice lo mismo; sin salir de la imagen; Esc cancela el arrastre", async () => {
    await abrirConLaImagen();
    expect((await valores(0)).split("|").map((n) => Number(n.replace(",", ".")))).toEqual([
      10, 10, 20, 15,
    ]);
    const l = await lienzo();
    const z = await zona(0).boundingBox();
    if (z === null) throw new Error("sin zona");
    const centro = { x: z.x + z.width / 2, y: z.y + z.height / 2 };
    // Mover 10 % de ancho a la derecha y 20 % de alto hacia abajo.
    await pagina.mouse.move(centro.x, centro.y);
    await pagina.mouse.down();
    await pagina.mouse.move(centro.x + l.width * 0.05, centro.y + l.height * 0.1, { steps: 4 });
    await pagina.mouse.move(centro.x + l.width * 0.1, centro.y + l.height * 0.2, { steps: 4 });
    await pagina.mouse.up();
    const [x, y, ancho, alto] = (await valores(0))
      .split("|")
      .map((n) => Number(n.replace(",", ".")));
    expect(x).toBeCloseTo(20, 0);
    expect(y).toBeCloseTo(30, 0);
    expect(ancho).toBe(20);
    expect(alto).toBe(15);
    // En pantalla la zona está donde dice su posición.
    const movida = await zona(0).boundingBox();
    expect(((movida?.x ?? 0) - l.x) / l.width).toBeCloseTo((x ?? 0) / 100, 2);
    // Muy afuera: no sale de la imagen (100 − ancho y 100 − alto como máximo).
    const c2 = {
      x: (movida?.x ?? 0) + (movida?.width ?? 0) / 2,
      y: (movida?.y ?? 0) + (movida?.height ?? 0) / 2,
    };
    await pagina.mouse.move(c2.x, c2.y);
    await pagina.mouse.down();
    await pagina.mouse.move(1915, 4590, { steps: 6 });
    await pagina.mouse.up();
    expect(await valores(0)).toBe("80|85|20|15");
    // Esc durante el arrastre: vuelve a donde estaba antes de empezar.
    const antes = await valores(0);
    const m = await zona(0).boundingBox();
    if (m === null) throw new Error("sin zona");
    await pagina.mouse.move(m.x + 10, m.y + 10);
    await pagina.mouse.down();
    await pagina.mouse.move(m.x - 120, m.y - 100, { steps: 5 });
    expect(await valores(0)).not.toBe(antes);
    await pagina.keyboard.press("Escape");
    await pagina.mouse.up();
    expect(await valores(0)).toBe(antes);
    expect(bloqueos).toEqual([]);
  });

  it("la manija de la esquina cambia el ancho y el alto (mínimo 5 %, sin salir de la imagen); las flechas y Ctrl+Z hacen lo mismo sin mouse", async () => {
    await abrirConLaImagen();
    const l = await lienzo();
    const z = await zona(1).boundingBox();
    if (z === null) throw new Error("sin zona");
    // La manija es la esquina inferior derecha: tirar de ella 10 % más ancho y 5 % más alto.
    const manija = { x: z.x + z.width - 4, y: z.y + z.height - 4 };
    await pagina.mouse.move(manija.x, manija.y);
    await pagina.mouse.down();
    await pagina.mouse.move(manija.x + l.width * 0.1, manija.y + l.height * 0.05, { steps: 6 });
    await pagina.mouse.up();
    const [x, y, ancho, alto] = (await valores(1))
      .split("|")
      .map((n) => Number(n.replace(",", ".")));
    expect([x, y]).toEqual([40, 10]);
    expect(ancho).toBeCloseTo(30, 0);
    expect(alto).toBeCloseTo(20, 0);
    // Hacia adentro hasta el mínimo.
    const z2 = await zona(1).boundingBox();
    if (z2 === null) throw new Error("sin zona");
    await pagina.mouse.move(z2.x + z2.width - 4, z2.y + z2.height - 4);
    await pagina.mouse.down();
    await pagina.mouse.move(z2.x - 200, z2.y - 200, { steps: 6 });
    await pagina.mouse.up();
    expect((await valores(1)).split("|").slice(2).join("|")).toBe("5|5");
    // Sin mouse: flechas con la zona enfocada y Ctrl+Z.
    await zona(2).focus();
    await pagina.keyboard.press("ArrowRight");
    await pagina.keyboard.press("Shift+ArrowDown");
    expect(await valores(2)).toBe("71|15|20|15");
    await pagina.keyboard.press("Alt+ArrowRight");
    expect(await valores(2)).toBe("71|15|21|15");
    await pagina.keyboard.press("Control+z");
    await pagina.keyboard.press("Control+z");
    await pagina.keyboard.press("Control+z");
    expect(await valores(2)).toBe("70|10|20|15");
    expect(bloqueos).toEqual([]);
  });

  it("con el dedo (táctil): arrastrar mueve la zona sin desplazar la pantalla", async () => {
    const contexto = await navegador.newContext({
      ignoreHTTPSErrors: true,
      hasTouch: true,
      isMobile: true,
      viewport: { width: 900, height: 1400 },
    });
    await contexto.addCookies([...mundo.cookies]);
    const tactil = await contexto.newPage();
    await tactil.goto(`${mundo.url}/catalogo/portal`);
    const sesion = await contexto.newCDPSession(tactil);
    const vistaTactil = tactil.getByRole("region", { name: "Vista previa" });
    await vistaTactil.locator("img").waitFor();
    await tactil.evaluate("window.scrollTo(0, 0)");
    await vistaTactil.locator("[data-pisada]").first().scrollIntoViewIfNeeded();
    const z = await vistaTactil.locator("[data-pisada]").first().boundingBox();
    const l = await vistaTactil.locator("div:has(> img)").first().boundingBox();
    if (z === null || l === null) throw new Error("sin medidas");
    const desplazamientoAntes = await tactil.evaluate("window.scrollY");
    const inicio = { x: z.x + z.width / 3, y: z.y + z.height / 3 };
    const toque = (
      tipo: "touchStart" | "touchMove" | "touchEnd",
      p: { x: number; y: number } | null,
    ) =>
      sesion.send("Input.dispatchTouchEvent", {
        type: tipo,
        touchPoints: p === null ? [] : [{ x: p.x, y: p.y }],
      });
    await toque("touchStart", inicio);
    for (let i = 1; i <= 6; i++)
      await toque("touchMove", {
        x: inicio.x + (l.width * 0.15 * i) / 6,
        y: inicio.y + (l.height * 0.1 * i) / 6,
      });
    await toque("touchEnd", null);
    const izquierda = (await enPorcentajes(vistaTactil.locator("[data-pisada]").first())).split(
      "|",
    )[0];
    expect(Number(izquierda)).toBeCloseTo(25, 0);
    expect(await tactil.evaluate("window.scrollY")).toBe(desplazamientoAntes);
    await contexto.close();
  });

  it("con la dirección escrita sin guardar el arrastre queda apagado (las zonas no son botones y el mouse no las mueve); al volver a la guardada vuelve", async () => {
    await abrirConLaImagen();
    const original = await valores(0);
    await pagina.getByLabel("Dirección de la imagen").fill(`${DIRECCION}?otra=1`);
    await expect.poll(() => vista().locator("img").count()).toBe(0);
    expect(await vista().getByRole("button").count()).toBe(0);
    const z = await zona(0).boundingBox();
    if (z === null) throw new Error("sin zona");
    await pagina.mouse.move(z.x + z.width / 2, z.y + z.height / 2);
    await pagina.mouse.down();
    await pagina.mouse.move(z.x + 80, z.y + 80, { steps: 4 });
    await pagina.mouse.up();
    expect(await valores(0)).toBe(original);
    await pagina.getByLabel("Dirección de la imagen").fill(DIRECCION);
    await vista().locator("img").waitFor();
    expect(await vista().getByRole("button").count()).toBe(3);
  });

  it("lo arrastrado se guarda con «Guardar» como cualquier zona: queda en la base donde quedó la zona", async () => {
    await abrirConLaImagen();
    const z = await zona(0).boundingBox();
    const l = await lienzo();
    if (z === null) throw new Error("sin zona");
    await pagina.mouse.move(z.x + z.width / 2, z.y + z.height / 2);
    await pagina.mouse.down();
    await pagina.mouse.move(z.x + z.width / 2 + l.width * 0.1, z.y + z.height / 2, { steps: 5 });
    await pagina.mouse.up();
    const escrito = (await valores(0)).split("|")[0] ?? "";
    await pagina.getByRole("button", { name: "Guardar" }).click();
    const dueno = mundo.mundo.dueno;
    await expect
      .poll(
        async () =>
          Number(
            (
              await dueno.query<{ x: string }>(
                "select min(x)::text as x from portal_zona where empresa_id = $1",
                [mundo.empresa],
              )
            ).rows[0]?.x,
          ),
        { timeout: 30_000 },
      )
      .toBeCloseTo(Number(escrito), 1);
    expect(bloqueos).toEqual([]);
  });
});
