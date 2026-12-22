import { readFileSync } from "node:fs";
import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { qrComoSvg } from "../../src/adaptadores/qr/qr-svg";
import { leerElQrDelSvg } from "../utilidades/qr-svg";
import { cartaDeBase } from "../integracion/carta-publica-apoyo";
import { crearDominio } from "../integracion/marcas-apoyo";
import { armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { abrirElMenuLateral } from "./apoyo/menu";
import { esperarLaAccion } from "./apoyo/accion";

/**
 * EL «PORTAL» DE LA EMPRESA, de punta a punta en la app REAL construida y como lo haría el gerente: entra por el menú (Catálogo, «Portal»), escribe la línea y el título, elige un color de paleta, quita el logo,
 * pasa a la B, pega la dirección de una imagen, guarda, recarga y ve lo guardado; en la base queda UN portal con la cuenta de la imagen anotada sola y su auditoría. Después, con la carta de la sucursal en línea,
 * escribe su zona (B), pasa a la A, escribe su tarjeta y guarda: quedan las dos (cambiar de variante no pierde la otra). Sin la perilla `vidriera_por_qr` la entrada no está.
 */
const base = inject("baseDePruebas");
const interruptor = { tipo: "INTERRUPTOR", encendida: true };
const IMAGEN = "https://res.cloudinary.com/mi-cuenta/image/upload/v1700000000/portal/fondo.jpg";
// El logo de la empresa, pegado con la forma de siempre (misma cuenta que la imagen: la cuenta se anota una sola vez).
// El host de carta de la marca que el recorrido da de alta: con UN solo portal servible, la raíz de ese host es el portal y su dirección corta es el host solo (PR 2, 0122).
const HOST_DE_CARTA = "carta.portal.localhost";
const LOGO = "https://res.cloudinary.com/mi-cuenta/image/upload/v1700000007/empresa/h.png";

describe.skipIf(base === null)("recorrido del portal de la empresa", () => {
  let navegador: Browser;

  beforeAll(async () => {
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
  });
  afterAll(async () => {
    await navegador?.close();
  });

  /** La misma pantalla en una pestaña nueva, para releer lo guardado sin una navegación en vuelo (`apoyo/accion.ts`). */
  const releerEnOtraPestana = async (p: Page): Promise<Page> => {
    const otra = await p.context().newPage();
    await otra.goto(p.url());
    return otra;
  };
  const menu = (pagina: Page) => pagina.getByRole("navigation", { name: "Navegación principal" });
  const abrir = async (mundo: MundoDelRecorrido): Promise<Page> => {
    const contexto = await navegador.newContext({ ignoreHTTPSErrors: true });
    await contexto.addCookies([...mundo.cookies]);
    const pagina = await contexto.newPage();
    await pagina.goto(`${mundo.url}/`);
    return pagina;
  };

  it("entrando por el menú: guardar el aspecto, recargar y ver lo guardado; la cuenta de la imagen se anota sola", async () => {
    if (base === null) return;
    const mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "vidriera"],
      perillas: { vidriera_por_qr: interruptor },
      activarModulosEnDesarrollo: true,
    });
    try {
      await crearDominio(mundo.mundo.dueno, mundo.mundo.marcaA, {
        host: HOST_DE_CARTA,
        superficie: "CARTA",
        canonico: true,
      });
      let pagina = await abrir(mundo);
      await abrirElMenuLateral(pagina);
      const entrada = menu(pagina).locator('a[href="/catalogo/portal"]');
      await entrada.waitFor({ state: "attached" });
      expect((await entrada.textContent())?.trim()).toBe("Portal");
      // Las entradas del área cuelgan de un desplegable: el clic va directo al enlace, que es lo que haría el toque.
      await entrada.dispatchEvent("click");
      await pagina.waitForURL(/\/catalogo\/portal$/);
      await pagina.getByLabel("Nombre de la empresa").waitFor();

      await pagina.getByLabel("Nombre de la empresa").fill("Nuestros locales");
      await pagina.getByLabel("Texto debajo del nombre", { exact: true }).fill("Elegí dónde ir");
      await pagina.getByLabel("Encabezado").selectOption({ label: "Azul" });
      await pagina.getByLabel("Dirección del logo").fill(LOGO);
      await pagina.getByRole("button", { name: "Quitar" }).first().click();
      await pagina.getByLabel("B · Imagen con tarjetas").check();
      await pagina.getByLabel("Dirección de la imagen").fill(IMAGEN);
      await esperarLaAccion(pagina, () => pagina.getByRole("button", { name: "Guardar" }).click());
      // Se espera a que el servidor haya guardado (no a que la red se aquiete): recargar antes de eso leería el portal sin crear.
      const dueno = mundo.mundo.dueno;
      await expect
        .poll(
          async () =>
            (
              await dueno.query("select 1 from portal_de_empresa where empresa_id = $1", [
                mundo.empresa,
              ])
            ).rowCount,
          { timeout: 30_000 },
        )
        .toBe(1);

      pagina = await releerEnOtraPestana(pagina);
      await pagina.getByLabel("Nombre de la empresa").waitFor();
      expect(await pagina.getByLabel("Nombre de la empresa").inputValue()).toBe("Nuestros locales");
      expect(await pagina.getByLabel("Texto debajo del nombre", { exact: true }).inputValue()).toBe(
        "Elegí dónde ir",
      );
      expect(await pagina.getByLabel("Dirección de la imagen").inputValue()).toBe(IMAGEN);
      expect(await pagina.getByLabel("Dirección del logo").inputValue()).toBe(LOGO);
      // Con el portal creado aparece su dirección pública y el QR descargable de ESA dirección (el SVG que baja es el que se dibuja a partir del texto que se ve). Con el host de carta de la marca dado de
      // alta y UN solo portal servible, la raíz del host es el portal: la dirección es el host solo (la corta). Sin host no hay dirección completa ni QR; con varios portales vale `/portal/<código>`
      // (lo cubren `portal-web.test.ts` y `portal-raiz.test.ts`).
      const direccion =
        (
          await pagina
            .locator("p", { hasText: `https://${HOST_DE_CARTA}` })
            .first()
            .textContent()
        )?.trim() ?? "";
      expect(direccion).toBe(`https://${HOST_DE_CARTA}`);
      const descarga = pagina.getByRole("link", { name: "Descargar QR" });
      // El navegador arma el PNG al hidratar: el enlace pasa del SVG al PNG (nombre `.png`, dirección `blob:`).
      await pagina.locator('a[download="qr-del-portal.png"][href^="blob:"]').waitFor();
      expect(await descarga.getAttribute("download")).toBe("qr-del-portal.png");
      // La descarga REAL del navegador (la política de contenido de la web no deja `blob:` en `connect-src`, pero bajar un enlace no pasa por ahí).
      const [bajada] = await Promise.all([pagina.waitForEvent("download"), descarga.click()]);
      expect(bajada.suggestedFilename()).toBe("qr-del-portal.png");
      const bytes = readFileSync(await bajada.path());
      expect([...bytes.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      // IHDR: ancho y alto (4 bytes cada uno, desde el byte 16).
      const ancho = bytes.readUInt32BE(16);
      expect(bytes.readUInt32BE(20)).toBe(ancho);
      expect(ancho).toBeGreaterThanOrEqual(1024);
      // El SVG que se ve (el mismo del que sale el PNG).
      const href = (await pagina.locator("img[data-qr]").getAttribute("src")) ?? "";
      const svgBajado = decodeURIComponent(href.replace("data:image/svg+xml;charset=utf-8,", ""));
      // Lo que baja se lee y dice la dirección que se ve; con el logo (si el traedor llegó a traerlo) o sin él, nunca otra cosa.
      expect(leerElQrDelSvg(svgBajado)).toBe(direccion);
      if (!svgBajado.includes("<image")) expect(svgBajado).toBe(qrComoSvg(direccion, "H"));
      await pagina.getByRole("button", { name: "Volver a mostrar" }).waitFor();

      const portales = await dueno.query<{
        variante: string;
        titulo: string | null;
        logo_visible: boolean;
        imagen_cuenta: string | null;
        logo_id_publico: string | null;
        color_encabezado: string | null;
      }>(
        "select variante, titulo, logo_visible, imagen_cuenta, logo_id_publico, color_encabezado from portal_de_empresa where empresa_id = $1",
        [mundo.empresa],
      );
      expect(portales.rows).toHaveLength(1);
      expect(portales.rows[0]).toMatchObject({
        variante: "B",
        titulo: "Elegí dónde ir",
        logo_visible: false,
        imagen_cuenta: "mi-cuenta",
        logo_id_publico: "empresa/h",
      });
      expect(portales.rows[0]?.color_encabezado).toMatch(/^#[0-9a-f]{6}$/);
      const cuentas = await dueno.query(
        "select 1 from cuenta_de_imagen_declarada where empresa_id = $1 and cuenta = 'mi-cuenta' and estado = 'ACTIVA'",
        [mundo.empresa],
      );
      expect(cuentas.rowCount).toBe(1);
      const auditoria = await dueno.query(
        "select accion from auditoria_empresa where empresa_id = $1 and accion in ('PORTAL_CREADO', 'CUENTA_DE_IMAGEN_DECLARADA') order by accion",
        [mundo.empresa],
      );
      expect(auditoria.rows.map((f: { accion: string }) => f.accion)).toEqual([
        "CUENTA_DE_IMAGEN_DECLARADA",
        "PORTAL_CREADO",
      ]);

      // Las sucursales: con la carta en línea hay zona (B) y tarjeta (A); las dos se guardan y sobreviven al cambio de variante.
      const sucursales = await dueno.query<{ id: string; nombre: string }>(
        "select id, nombre from sucursal where empresa_id = $1 order by nombre",
        [mundo.empresa],
      );
      expect(sucursales.rows).toHaveLength(1);
      const sucursalId = sucursales.rows[0]?.id ?? "";
      const nombreDeLaSucursal = sucursales.rows[0]?.nombre ?? "";
      await cartaDeBase(dueno, mundo.empresa, sucursalId, { nombre: "Casa central" });
      // La CSP real bloquea un `style=` en el HTML: la posición de la zona de la vista previa va por CSSOM (si no, la zona queda arriba a la izquierda y la consola avisa).
      const estilosBloqueados: string[] = [];
      pagina.on("console", (m) => {
        if (/Applying inline style violates/.test(m.text())) estilosBloqueados.push(m.text());
      });
      await pagina.reload();
      // Con la B cada sucursal es una fila corta, sin campos de porcentaje: su zona nace con la caja por defecto (3 %, 3 %, 30 % × 22 %).
      await pagina.getByRole("listitem").filter({ hasText: nombreDeLaSucursal }).first().waitFor();
      expect(await pagina.getByLabel("Izquierda", { exact: true }).count()).toBe(0);
      const zonaDeLaVista = pagina
        .getByRole("region", { name: "Vista previa" })
        .locator("[data-pisada]");
      await zonaDeLaVista.waitFor();
      const cajaDeLaZona = await zonaDeLaVista.boundingBox();
      const cajaDelLienzo = await zonaDeLaVista.locator("xpath=..").boundingBox();
      expect(cajaDeLaZona && cajaDelLienzo).toBeTruthy();
      if (cajaDeLaZona !== null && cajaDelLienzo !== null) {
        expect((cajaDeLaZona.x - cajaDelLienzo.x) / cajaDelLienzo.width).toBeCloseTo(0.03, 2);
        expect(cajaDeLaZona.width / cajaDelLienzo.width).toBeCloseTo(0.3, 2);
      }
      expect(estilosBloqueados).toEqual([]);
      await esperarLaAccion(pagina, () => pagina.getByRole("button", { name: "Guardar" }).click());
      await expect
        .poll(
          async () =>
            (
              await dueno.query(
                "select 1 from portal_zona where empresa_id = $1 and sucursal_id = $2 and x = 3.00 and y = 3.00 and ancho = 30.00 and alto = 22.00",
                [mundo.empresa, sucursalId],
              )
            ).rowCount,
          { timeout: 30_000 },
        )
        .toBe(1);
      pagina = await releerEnOtraPestana(pagina);
      await pagina.getByLabel("A · Listado de tarjetas").check();
      await pagina.getByLabel("Nombre", { exact: true }).fill("Casa central");
      await pagina.getByLabel("Teléfono").fill("299123456");
      await pagina
        .getByRole("region", { name: "Vista previa" })
        .getByText("Casa central")
        .waitFor();
      await pagina.getByRole("button", { name: "Guardar" }).click();
      await expect
        .poll(
          async () =>
            (
              await dueno.query(
                "select 1 from portal_tarjeta where empresa_id = $1 and sucursal_id = $2 and nombre = 'Casa central' and telefono = '299123456' and visible",
                [mundo.empresa, sucursalId],
              )
            ).rowCount,
          { timeout: 30_000 },
        )
        .toBe(1);
      const zonas = await dueno.query("select 1 from portal_zona where empresa_id = $1", [
        mundo.empresa,
      ]);
      expect(zonas.rowCount).toBe(1);
    } finally {
      await mundo.cerrar();
    }
  });

  it("sin la perilla (apagada de base) la entrada no está", async () => {
    if (base === null) return;
    const mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "vidriera"],
      activarModulosEnDesarrollo: true,
    });
    try {
      const pagina = await abrir(mundo);
      await pagina.waitForLoadState("networkidle");
      await abrirElMenuLateral(pagina);
      expect(await menu(pagina).locator('a[href="/catalogo/portal"]').count()).toBe(0);
    } finally {
      await mundo.cerrar();
    }
  });
});
