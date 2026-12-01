import { randomBytes } from "node:crypto";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { cartaDeBase, cuentaDeImagenDeBase } from "../integracion/carta-publica-apoyo";
import { crearDominio } from "../integracion/marcas-apoyo";
import { levantarFachadaHttps, type FachadaHttps } from "./apoyo/fachada-https";
import { armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import {
  levantarProveedorDeImagenesSimulado,
  type ProveedorDeImagenesSimulado,
} from "./apoyo/proveedor-de-imagenes-simulado";
import { vigilar, type Vigilante } from "./apoyo/vigilante";

/**
 * LA IMAGEN Y LAS FOTOS DEL PORTAL como las ve el comensal, de punta a punta en la app REAL y en Chromium: la variante B dibuja la imagen con una zona por sucursal (un enlace con foco y con su nombre) y la tarjeta
 * su foto, todo desde la dirección PROPIA del portal (la CSP no deja imágenes de otro sitio): el servidor las trae del proveedor (simulado en 127.0.0.1, con la guarda de red y el traedor REALES), las valida y las
 * entrega. Sin violar la CSP ni salir a otro host. Una versión que no es la guardada, un lugar que no existe o una cuenta que la empresa retiró son el MISMO 404 y no cuestan un pedido al proveedor.
 */
const base = inject("baseDePruebas");
const HOST = "portal.imagenes.localhost";
const IMAGEN = "/demo/image/upload/c_limit,w_1600,h_1600,f_webp,q_80/v1700000000/portal/fondo.jpg";
const FOTO = "/demo/image/upload/c_fill,ar_4:3,w_480,f_webp,q_80/v1700000001/portal/foto.jpg";

describe.skipIf(base === null)("recorrido de las imágenes del portal público", () => {
  let proveedor: ProveedorDeImagenesSimulado;
  let mundo: MundoDelRecorrido;
  let fachada: FachadaHttps;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let codigoDelPortal: string;
  let codigoDeLaCarta: string;
  let empresaCuenta: string;

  const url = (ruta: string) => `https://${HOST}:${fachada.puerto}${ruta}`;
  // Node no resuelve `*.localhost` (el navegador sí): se llega por 127.0.0.1 con el `Host` del portal, que es lo que mira la puerta.
  const pedir = (ruta: string) =>
    contexto.request.get(`https://127.0.0.1:${fachada.puerto}${ruta}`, {
      headers: { host: `${HOST}:${fachada.puerto}` },
    });

  beforeAll(async () => {
    if (base === null) return;
    proveedor = await levantarProveedorDeImagenesSimulado();
    proveedor.servir(IMAGEN);
    proveedor.servir(FOTO);
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "vidriera"],
      perillas: { vidriera_por_qr: { tipo: "INTERRUPTOR", encendida: true } },
      activarModulosEnDesarrollo: true,
      proveedorDeImagenes: proveedor.puerto,
    });
    const dueno = mundo.mundo.dueno;
    await crearDominio(dueno, mundo.mundo.marcaA, {
      host: HOST,
      superficie: "CARTA",
      canonico: true,
    });
    fachada = await levantarFachadaHttps(HOST, mundo.app.puerto);
    const sucursal = (
      await dueno.query<{ id: string }>("select id from sucursal where empresa_id = $1 limit 1", [
        mundo.empresa,
      ])
    ).rows[0]?.id as string;
    const persona = (
      await dueno.query<{ persona_id: string }>(
        "select persona_id from membresia where empresa_id = $1 limit 1",
        [mundo.empresa],
      )
    ).rows[0]?.persona_id as string;
    empresaCuenta = await cuentaDeImagenDeBase(dueno, mundo.empresa, persona, "demo");
    codigoDeLaCarta = (
      await cartaDeBase(dueno, mundo.empresa, sucursal, { nombre: "Casa central" })
    ).codigo;
    codigoDelPortal = randomBytes(16).toString("base64url");
    const portal = (
      await dueno.query<{ id: string }>(
        `insert into portal_de_empresa (empresa_id, codigo, variante, imagen_proveedor, imagen_cuenta, imagen_id_publico, imagen_version, imagen_extension)
         values ($1, $2, 'B', 'CLOUDINARY', 'demo', 'portal/fondo', '1700000000', 'jpg') returning id`,
        [mundo.empresa, codigoDelPortal],
      )
    ).rows[0]?.id as string;
    await dueno.query(
      `insert into portal_tarjeta (portal_id, sucursal_id, empresa_id, orden, visible, nombre, foto_proveedor, foto_cuenta, foto_id_publico, foto_version, foto_extension)
       values ($1, $2, $3, 0, true, 'Casa central', 'CLOUDINARY', 'demo', 'portal/foto', '1700000001', 'jpg')`,
      [portal, sucursal, mundo.empresa],
    );
    await dueno.query(
      "insert into portal_zona (portal_id, sucursal_id, empresa_id, x, y, ancho, alto, visible) values ($1, $2, $3, 10, 20, 30, 40, true)",
      [portal, sucursal, mundo.empresa],
    );
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
    contexto = await navegador.newContext({
      ignoreHTTPSErrors: true,
      viewport: { width: 800, height: 900 },
    });
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST);
  });
  afterAll(async () => {
    await navegador?.close();
    await fachada?.cerrar();
    await mundo?.cerrar();
    await proveedor?.cerrar();
  });

  it("la B dibuja la imagen con su zona sobre ella y la foto de la tarjeta, todo desde la dirección propia del portal, sin violar la CSP", async () => {
    const r = await pagina.goto(url(`/portal/${codigoDelPortal}`));
    expect(r?.status()).toBe(200);
    const imagen = pagina.locator("img[src$='/imagen/1700000000.webp']");
    await imagen.waitFor();
    expect(await imagen.getAttribute("src")).toBe(
      `/portal/${codigoDelPortal}/imagen/1700000000.webp`,
    );
    const foto = pagina.locator("img[src$='/foto/0/1700000001.webp']");
    await foto.waitFor();
    await pagina.waitForLoadState("networkidle");
    // El navegador las decodificó: son imágenes de verdad.
    for (const sel of [
      "img[src$='/imagen/1700000000.webp']",
      "img[src$='/foto/0/1700000001.webp']",
    ]) {
      expect(await pagina.evaluate(`(() => document.querySelector("${sel}").naturalWidth)()`)).toBe(
        120,
      );
    }
    // La zona es un enlace con su nombre y está donde se marcó: 10 % de izquierda y 30 % de ancho de la imagen.
    const zona = pagina
      .locator("a[href='/" + codigoDeLaCarta + "'][aria-label='Ver la carta de Casa central']")
      .first();
    const cajaZona = await zona.boundingBox();
    const cajaImagen = await imagen.boundingBox();
    expect(cajaZona && cajaImagen).toBeTruthy();
    if (cajaZona === null || cajaImagen === null) return;
    expect((cajaZona.x - cajaImagen.x) / cajaImagen.width).toBeCloseTo(0.1, 1);
    expect(cajaZona.width / cajaImagen.width).toBeCloseTo(0.3, 1);
    // Y se llega con el teclado: el foco cae en el enlace.
    await pagina.keyboard.press("Tab");
    await pagina.keyboard.press("Tab");
    expect(
      await pagina.evaluate(`(() => document.activeElement?.getAttribute("aria-label"))()`),
    ).toBe("Ver la carta de Casa central");
    // El listado de texto sigue debajo de la imagen: la imagen no es la única forma de llegar.
    expect(await pagina.getByRole("link", { name: "Ver la carta de Casa central" }).count()).toBe(
      2,
    );
    expect(vigilante.tomar()).toEqual([]);
  });

  it("la imagen servida es image/webp validada y al proveedor salió un viaje por imagen (la memoria evita el resto)", async () => {
    const respuesta = await pedir(`/portal/${codigoDelPortal}/imagen/1700000000.webp`);
    expect(respuesta.status()).toBe(200);
    expect(respuesta.headers()["content-type"]).toBe("image/webp");
    expect(respuesta.headers()["x-content-type-options"]).toBe("nosniff");
    expect(respuesta.headers()["set-cookie"]).toBeUndefined();
    const cuerpo = await respuesta.body();
    expect(cuerpo.subarray(0, 4).toString("latin1")).toBe("RIFF");
    expect(proveedor.pedidos.map((p) => p.ruta).sort()).toEqual([FOTO, IMAGEN].sort());
    expect(proveedor.pedidos.every((p) => p.hostDelProveedor === "res.cloudinary.com")).toBe(true);
  });

  it("lo que no se sirve es el MISMO 404 sin guardar y sin un pedido más: versión que no es la guardada, lugar inexistente o mal escrito, código inventado", async () => {
    const antes = proveedor.pedidos.length;
    const rutas = [
      `/portal/${codigoDelPortal}/imagen/1699999999.webp`,
      `/portal/${codigoDelPortal}/imagen/1700000000`,
      `/portal/${codigoDelPortal}/foto/5/1700000001.webp`,
      `/portal/${codigoDelPortal}/foto/00/1700000001.webp`,
      `/portal/${codigoDelPortal}/foto/-1/1700000001.webp`,
      `/portal/${codigoDelPortal}/foto/0/1799999999.webp`,
      `/portal/no-existe-0123456789ab/imagen/1700000000.webp`,
    ];
    for (const ruta of rutas) {
      const r = await pedir(ruta);
      expect(r.status(), ruta).toBe(404);
      expect(r.headers()["cache-control"], ruta).toBe("private, no-store");
      expect((await r.body()).length, ruta).toBe(0);
    }
    expect(proveedor.pedidos).toHaveLength(antes);
  });

  it("si la empresa retira la cuenta, la página deja de enlazar las imágenes y las rutas responden 404 (la imagen de una cuenta retirada nunca se emite)", async () => {
    const dueno = mundo.mundo.dueno;
    const persona = (
      await dueno.query<{ persona_id: string }>(
        "select persona_id from membresia where empresa_id = $1 limit 1",
        [mundo.empresa],
      )
    ).rows[0]?.persona_id as string;
    await dueno.query(
      "update cuenta_de_imagen_declarada set estado = 'RETIRADA', retirada_por = $2, motivo_de_retiro = 'prueba' where id = $1",
      [empresaCuenta, persona],
    );
    const r = await pedir(`/portal/${codigoDelPortal}/imagen/1700000000.webp`);
    expect(r.status()).toBe(404);
    // La memoria no la entrega: la cuenta se mira ANTES, con la página como esté en ese momento.
    const html = await (await pedir(`/portal/${codigoDelPortal}`)).text();
    expect(html).not.toContain("/imagen/1700000000.webp");
    expect(html).not.toContain("/foto/0/");
    expect(html).toContain("Ver la carta de Casa central");
  });
});
