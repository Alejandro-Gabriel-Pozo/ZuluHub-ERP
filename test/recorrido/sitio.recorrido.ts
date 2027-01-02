import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { cartaDeBase } from "../integracion/carta-publica-apoyo";
import { crearDominio, crearDominioDeEmpresa } from "../integracion/marcas-apoyo";
import { cuitUnico, nombreUnico } from "../integracion/unicos";
import { esperarLaAccion } from "./apoyo/accion";
import { levantarFachadaHttps, type FachadaHttps } from "./apoyo/fachada-https";
import { abrirElMenuLateral } from "./apoyo/menu";
import { armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import {
  levantarProveedorDeImagenesSimulado,
  type ProveedorDeImagenesSimulado,
} from "./apoyo/proveedor-de-imagenes-simulado";

/**
 * EL SITIO DE LA EMPRESA de punta a punta en la app REAL: el gerente entra por el menú («Sitio»), carga título y texto, guarda con doble toque (un sitio, una auditoría),
 * ve que todavía no está publicado (el host responde la página neutra), lo publica y lo ve en su dominio con la grilla de tarjetas del portal; otra empresa en otro
 * dominio no muestra nada de la primera; sin JavaScript se lee igual; al dejar de publicarlo vuelve la neutra. Con `PEDERNAL_CAPTURAS` deja las capturas en esa carpeta.
 */
const base = inject("baseDePruebas");
const HOST_A = "sitio.posada.localhost";
const HOST_B = "sitio.otra.localhost";
const HOST_DE_CARTA = "carta.posada.localhost";
/** La ruta que la app le pide al proveedor por la foto de la tarjeta. */
const FOTO = "/mi-cuenta/image/upload/c_fill,ar_4:3,w_480,f_webp,q_80/v1700000000/sitio/frente.jpg";
const CAPTURAS = process.env["PEDERNAL_CAPTURAS"] ?? "";

describe.skipIf(base === null)("recorrido del sitio de la empresa", () => {
  let mundo: MundoDelRecorrido;
  let proveedor: ProveedorDeImagenesSimulado;
  let fachadaA: FachadaHttps;
  let fachadaB: FachadaHttps;
  let navegador: Browser;

  const capturar = async (pagina: Page, nombre: string): Promise<void> => {
    if (CAPTURAS === "") return;
    mkdirSync(CAPTURAS, { recursive: true });
    await pagina.screenshot({ path: join(CAPTURAS, `${nombre}.png`), fullPage: true });
  };
  const visitar = async (
    url: string,
    ancho: number,
    javaScriptEnabled = true,
  ): Promise<{ pagina: Page; estado: number | undefined }> => {
    const contexto = await navegador.newContext({
      ignoreHTTPSErrors: true,
      javaScriptEnabled,
      viewport: { width: ancho, height: 800 },
      deviceScaleFactor: 2,
    });
    const pagina = await contexto.newPage();
    const respuesta = await pagina.goto(url);
    return { pagina, estado: respuesta?.status() };
  };
  const contar = async (consulta: string): Promise<number> =>
    (await mundo.mundo.dueno.query(consulta, [mundo.empresa])).rowCount ?? 0;

  beforeAll(async () => {
    if (base === null) return;
    proveedor = await levantarProveedorDeImagenesSimulado();
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "vidriera"],
      perillas: { vidriera_por_qr: { tipo: "INTERRUPTOR", encendida: true } },
      activarModulosEnDesarrollo: true,
      proveedorDeImagenes: proveedor.puerto,
    });
    const dueno = mundo.mundo.dueno;
    await crearDominio(dueno, mundo.mundo.marcaA, {
      host: HOST_DE_CARTA,
      superficie: "CARTA",
      canonico: true,
    });
    await crearDominioDeEmpresa(dueno, mundo.empresa, { host: HOST_A, superficie: "SITIO" });

    // El portal de la empresa: de sus tarjetas salen las sucursales del sitio.
    const sucursal = (
      await dueno.query<{ id: string }>("select id from sucursal where empresa_id = $1 limit 1", [
        mundo.empresa,
      ])
    ).rows[0]?.id as string;
    await cartaDeBase(dueno, mundo.empresa, sucursal, { nombre: "Casa central" });
    const portal = (
      await dueno.query<{ id: string }>(
        "insert into portal_de_empresa (empresa_id, codigo) values ($1, $2) returning id",
        [mundo.empresa, randomBytes(16).toString("base64url")],
      )
    ).rows[0]?.id as string;
    await dueno.query(
      `insert into portal_tarjeta (portal_id, sucursal_id, empresa_id, orden, nombre, telefono, foto_proveedor, foto_cuenta, foto_id_publico, foto_version, foto_extension)
       values ($1, $2, $3, 0, 'Casa central', '299123456', 'CLOUDINARY', 'mi-cuenta', 'sitio/frente', '1700000000', 'jpg')`,
      [portal, sucursal, mundo.empresa],
    );
    await dueno.query(
      `insert into cuenta_de_imagen_declarada (empresa_id, proveedor, cuenta, clave_idempotencia, huella, declarada_por)
       values ($1, 'CLOUDINARY', 'mi-cuenta', $2, $3, (select id from persona limit 1))`,
      [mundo.empresa, randomBytes(16).toString("base64url"), "a".repeat(64)],
    );
    proveedor.servir(FOTO);

    // Otra empresa, en otro dominio, con su sitio ya publicado.
    const otra = (
      await dueno.query<{ id: string }>(
        `insert into empresa (tenant_id, cuit, razon_social, estado)
         select tenant_id, $2, $3, 'ACTIVE' from empresa where id = $1 returning id`,
        [mundo.empresa, cuitUnico(), nombreUnico("otra")],
      )
    ).rows[0]?.id as string;
    await dueno.query(
      "insert into modulo_de_empresa (empresa_id, modulo) values ($1, 'vidriera')",
      [otra],
    );
    await dueno.query(
      "insert into sitio_de_empresa (empresa_id, titulo, publicado, creado_por) values ($1, 'Hostería del Cerro', true, (select id from persona limit 1))",
      [otra],
    );
    await crearDominioDeEmpresa(dueno, otra, { host: HOST_B, superficie: "SITIO" });

    fachadaA = await levantarFachadaHttps(HOST_A, mundo.app.puerto);
    fachadaB = await levantarFachadaHttps(HOST_B, mundo.app.puerto);
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
  });
  afterAll(async () => {
    await navegador?.close();
    await fachadaA?.cerrar();
    await fachadaB?.cerrar();
    await mundo?.cerrar();
    await proveedor?.cerrar();
  });

  it("del menú al sitio público: guardar, publicar, verlo, no mezclar empresas y apagarlo", async () => {
    if (base === null) return;
    const urlA = `https://${HOST_A}:${String(fachadaA.puerto)}/`;
    const urlB = `https://${HOST_B}:${String(fachadaB.puerto)}/`;
    const contexto = await navegador.newContext({
      ignoreHTTPSErrors: true,
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
    });
    await contexto.addCookies([...mundo.cookies]);
    const pagina = await contexto.newPage();
    await pagina.goto(`${mundo.url}/`);
    const menu = await abrirElMenuLateral(pagina);
    const entrada = menu.locator('a[href="/catalogo/sitio"]');
    await entrada.waitFor({ state: "attached" });
    await entrada.dispatchEvent("click");
    await pagina.waitForURL(/\/catalogo\/sitio$/);

    await pagina.getByLabel("Título del sitio").fill("Posada del Río");
    await pagina.getByLabel("Título de las sucursales").fill("Nuestras casas");
    await pagina
      .getByLabel("Texto", { exact: true })
      .fill("Tres lugares, una misma manera de recibir.\n\nCiudad, costa y montaña.");
    await capturar(pagina, "1-editor-sin-guardar");
    await esperarLaAccion(pagina, () => pagina.getByRole("button", { name: "Guardar" }).dblclick());
    await expect.poll(() => contar("select 1 from sitio_de_empresa where empresa_id = $1")).toBe(1);
    expect(
      await contar(
        "select 1 from auditoria_empresa where empresa_id = $1 and accion = 'SITIO_CREADO'",
      ),
    ).toBe(1);
    await pagina.getByText("No publicado", { exact: true }).waitFor();

    // Guardado pero sin publicar: el dominio responde la página neutra.
    const apagado = await visitar(urlA, 390);
    expect(apagado.estado).toBe(404);
    expect(await apagado.pagina.content()).not.toContain("Posada del Río");
    await capturar(apagado.pagina, "2-apagado-neutra");

    await esperarLaAccion(pagina, () =>
      pagina.getByRole("button", { name: "Publicar el sitio" }).click(),
    );
    await pagina.getByText("Publicado", { exact: true }).waitFor();
    await capturar(pagina, "3-editor-publicado");

    for (const [ancho, nombre] of [
      [390, "4-sitio-celular"],
      [360, "5-sitio-360"],
      [1280, "6-sitio-escritorio"],
    ] as const) {
      const { pagina: sitio, estado } = await visitar(urlA, ancho);
      expect(estado).toBe(200);
      expect(await sitio.locator("h1").allTextContents()).toEqual(["Posada del Río"]);
      await sitio.getByRole("heading", { name: "Nuestras casas" }).waitFor();
      expect(await sitio.locator('a[href="tel:299123456"]').count()).toBe(1);
      expect(
        await sitio
          .getByRole("link", { name: "Ver la carta de Casa central" })
          .getAttribute("href"),
      ).toMatch(new RegExp(`^https://${HOST_DE_CARTA.replaceAll(".", "\\.")}/`));
      await expect
        .poll(() => sitio.evaluate("document.querySelector('img').naturalWidth"))
        .toBeGreaterThan(0);
      // El documento no es más ancho que la pantalla pedida: sin corrimiento lateral.
      expect(await sitio.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(
        ancho,
      );
      expect(await sitio.content()).not.toContain("Hostería del Cerro");
      await capturar(sitio, nombre);
    }

    const sinJs = await visitar(urlA, 390, false);
    await sinJs.pagina.getByText("Ciudad, costa y montaña.").waitFor();

    const deB = await visitar(urlB, 390);
    expect(deB.estado).toBe(200);
    expect(await deB.pagina.locator("h1").textContent()).toBe("Hostería del Cerro");
    const contenidoDeB = await deB.pagina.content();
    for (const deA of ["Posada del Río", "Casa central", "299123456"])
      expect(contenidoDeB).not.toContain(deA);
    await capturar(deB.pagina, "7-otra-empresa-otro-dominio");

    await esperarLaAccion(pagina, () =>
      pagina.getByRole("button", { name: "Dejar de publicar" }).click(),
    );
    await pagina.getByText("No publicado", { exact: true }).waitFor();
    expect((await visitar(urlA, 390)).estado).toBe(404);
  });
});
