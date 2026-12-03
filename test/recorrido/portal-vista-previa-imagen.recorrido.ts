import { chromium, type Browser, type Page } from "playwright";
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
});
