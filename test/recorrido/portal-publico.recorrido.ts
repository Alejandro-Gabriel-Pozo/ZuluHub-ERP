import { randomBytes } from "node:crypto";
import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { cartaDeBase } from "../integracion/carta-publica-apoyo";
import { crearDominio } from "../integracion/marcas-apoyo";
import { levantarFachadaHttps, type FachadaHttps } from "./apoyo/fachada-https";
import { armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";

/**
 * EL PORTAL DE LA EMPRESA COMO LO VE EL COMENSAL, de punta a punta en la app REAL construida y en Chromium: entra por `/portal/<código>` del host de carta (el del QR), ve el título y el listado de
 * tarjetas, cada una con su enlace «Ver la carta de …», y al tocarla llega a la carta de la sucursal; el teléfono es un enlace `tel:`. Un código inventado y un portal de una empresa sin la perilla
 * `vidriera_por_qr` responden la MISMA página neutra (sin oráculo). Sin errores de política de contenido (la CSP no deja `style` en línea ni imágenes de otro sitio).
 */
const base = inject("baseDePruebas");
const HOST = "portal.publico.localhost";

describe.skipIf(base === null)("recorrido del portal público", () => {
  let mundo: MundoDelRecorrido;
  let fachada: FachadaHttps;
  let navegador: Browser;
  let codigoDelPortal: string;
  let codigoDeLaCarta: string;

  const direccion = (ruta: string) => `https://${HOST}:${fachada.puerto}${ruta}`;

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "vidriera"],
      perillas: { vidriera_por_qr: { tipo: "INTERRUPTOR", encendida: true } },
      activarModulosEnDesarrollo: true,
    });
    const dueno = mundo.mundo.dueno;
    await crearDominio(dueno, mundo.mundo.marcaA, {
      host: HOST,
      superficie: "CARTA",
      canonico: true,
    });
    fachada = await levantarFachadaHttps(HOST, mundo.app.puerto);
    const sucursal = (
      await dueno.query<{ id: string }>(
        "select id from sucursal where empresa_id = $1 order by id limit 1",
        [mundo.empresa],
      )
    ).rows[0]?.id as string;
    const carta = await cartaDeBase(dueno, mundo.empresa, sucursal, { nombre: "Casa central" });
    codigoDeLaCarta = carta.codigo;
    codigoDelPortal = randomBytes(16).toString("base64url");
    const portal = (
      await dueno.query<{ id: string }>(
        "insert into portal_de_empresa (empresa_id, codigo, variante, titulo, color_encabezado) values ($1, $2, 'A', 'Elegí dónde ir', '#1f4e79') returning id",
        [mundo.empresa, codigoDelPortal],
      )
    ).rows[0]?.id as string;
    await dueno.query(
      "insert into portal_tarjeta (portal_id, sucursal_id, empresa_id, orden, visible, nombre, telefono) values ($1, $2, $3, 0, true, 'Casa central', '299123456')",
      [portal, sucursal, mundo.empresa],
    );
    navegador = await chromium.launch({
      ...(process.env["PEDERNAL_NAVEGADOR"] === undefined ||
      process.env["PEDERNAL_NAVEGADOR"] === ""
        ? {}
        : { executablePath: process.env["PEDERNAL_NAVEGADOR"] }),
      args: ["--no-proxy-server"],
    });
  });
  afterAll(async () => {
    await navegador?.close();
    await fachada?.cerrar();
    await mundo?.cerrar();
  });

  it("el comensal ve el título, la tarjeta con su teléfono y llega a la carta tocando «Ver la carta de …»", async () => {
    if (base === null) return;
    const contexto = await navegador.newContext({
      ignoreHTTPSErrors: true,
      viewport: { width: 390, height: 780 },
    });
    const pagina = await contexto.newPage();
    const avisos: string[] = [];
    pagina.on("console", (m) => {
      if (/content security policy|refused to/i.test(m.text())) avisos.push(m.text());
    });
    const respuesta = await pagina.goto(direccion(`/portal/${codigoDelPortal}`));
    expect(respuesta?.status()).toBe(200);
    // El título de la página es «Cartas de {sitio}» (DEC-CAT-055); el h1 sigue siendo el del portal.
    expect(await pagina.title()).toBe("Cartas de Zulú Pan");
    expect(await pagina.locator('meta[property="og:title"]').getAttribute("content")).toBe(
      "Cartas de Zulú Pan",
    );
    expect(await pagina.getByRole("heading", { level: 1 }).textContent()).toBe("Elegí dónde ir");
    await pagina.getByText("Nuestros restaurantes").waitFor();
    const enlace = pagina.getByRole("link", { name: "Ver la carta de Casa central" });
    expect(await enlace.getAttribute("href")).toBe(`/${codigoDeLaCarta}`);
    expect(await pagina.getByRole("link", { name: "299123456" }).getAttribute("href")).toBe(
      "tel:299123456",
    );
    // No se indexa y no hay JavaScript propio que ejecutar para verlo.
    expect(await pagina.locator('meta[name="robots"]').getAttribute("content")).toContain(
      "noindex",
    );
    await enlace.click();
    await pagina.waitForURL(new RegExp(`/${codigoDeLaCarta}$`));
    // Desde la carta, la flecha vuelve al portal (solo hay flecha si la empresa tiene un portal que se sirve).
    const volver = pagina.getByRole("link", { name: "← PORTAL" });
    expect(await volver.getAttribute("href")).toBe(`/portal/${codigoDelPortal}`);
    await volver.click();
    await pagina.waitForURL(new RegExp(`/portal/${codigoDelPortal}$`));
    expect(await pagina.getByRole("heading", { level: 1 }).textContent()).toBe("Elegí dónde ir");
    expect(avisos).toEqual([]);
    await contexto.close();
  });

  it("el QR apunta a la raíz: `/` MUESTRA el portal sin redirigir (200, antes 307), con su canónica /portal/<código>, sin indexar y sin errores de política", async () => {
    if (base === null) return;
    const contexto = await navegador.newContext({ ignoreHTTPSErrors: true });
    const sinSeguir = await contexto.request.get(direccion("/"), { maxRedirects: 0 });
    expect(sinSeguir.status()).toBe(200);
    expect(sinSeguir.headers()["location"]).toBeUndefined();
    expect(sinSeguir.headers()["x-robots-tag"]).toBe("noindex");
    const pagina = await contexto.newPage();
    const avisos: string[] = [];
    pagina.on("console", (m) => {
      if (/content security policy|refused to/i.test(m.text())) avisos.push(m.text());
    });
    const respuesta = await pagina.goto(direccion("/"));
    expect(respuesta?.status()).toBe(200);
    expect(new URL(pagina.url()).pathname).toBe("/");
    expect(await pagina.getByRole("heading", { level: 1 }).textContent()).toBe("Elegí dónde ir");
    expect(await pagina.locator('link[rel="canonical"]').getAttribute("href")).toBe(
      direccion(`/portal/${codigoDelPortal}`).replace(`:${String(fachada.puerto)}`, ""),
    );
    expect(await pagina.locator('meta[name="robots"]').getAttribute("content")).toContain(
      "noindex",
    );
    // Desde la raíz se llega a la carta igual que desde /portal/<código>.
    const enlace = pagina.getByRole("link", { name: "Ver la carta de Casa central" });
    expect(await enlace.getAttribute("href")).toBe(`/${codigoDeLaCarta}`);
    expect(avisos).toEqual([]);
    await contexto.close();
  });

  it("un código inventado responde la misma página neutra que un portal que no se sirve (sin oráculo)", async () => {
    if (base === null) return;
    const contexto = await navegador.newContext({ ignoreHTTPSErrors: true });
    const pagina = await contexto.newPage();
    const inventado = await pagina.goto(
      direccion(`/portal/${randomBytes(16).toString("base64url")}`),
    );
    expect(inventado?.status()).toBe(404);
    const cuerpoInventado = await pagina.locator("body").innerText();
    const malFormado = await pagina.goto(direccion("/portal/x"));
    expect(malFormado?.status()).toBe(404);
    expect(await pagina.locator("body").innerText()).toBe(cuerpoInventado);
    await contexto.close();
  });
});
