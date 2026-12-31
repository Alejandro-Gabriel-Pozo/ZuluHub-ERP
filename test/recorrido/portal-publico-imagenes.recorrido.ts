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
 * LA IMAGEN Y LAS FOTOS DEL PORTAL como las ve el comensal, de punta a punta en la app REAL y en Chromium: la variante B dibuja la imagen con una zona por sucursal que tiene zona (un enlace con foco y con su nombre) y, debajo,
 * la tarjeta (con su foto) de la que NO tiene zona (dueño, 03/12/2026: «Sí, tarjeta para la que no tenga zona»). «Costa» tiene zona y «Casa central» tarjeta, todo desde la dirección PROPIA del portal (la CSP no deja imágenes de otro sitio): el servidor las trae del proveedor (simulado en 127.0.0.1, con la guarda de red y el traedor REALES), las valida y las
 * entrega. Sin violar la CSP ni salir a otro host. Una versión que no es la guardada, un lugar que no existe o una cuenta que la empresa retiró son el MISMO 404 y no cuestan un pedido al proveedor.
 */
const base = inject("baseDePruebas");
const HOST = "portal.imagenes.localhost";
const IMAGEN = "/demo/image/upload/c_limit,w_1600,h_1600,f_webp,q_80/v1700000000/portal/fondo.jpg";
const FOTO = "/demo/image/upload/c_fill,ar_4:3,w_480,f_webp,q_80/v1700000001/portal/foto.jpg";
const LOGO_DE_LA_EMPRESA =
  "/demo/image/upload/c_limit,w_240,h_240,f_webp,q_80/v1700000005/empresa/h.png";
const LOGO_DE_LA_CARTA =
  "/demo/image/upload/c_limit,w_240,h_240,f_webp,q_80/v1700000009/logos/sucursal.png";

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
  let codigoDeLaCartaConZona: string;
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
    proveedor.servir(LOGO_DE_LA_EMPRESA);
    proveedor.servir(LOGO_DE_LA_CARTA);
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
    const carta = await cartaDeBase(dueno, mundo.empresa, sucursal, { nombre: "Casa central" });
    codigoDeLaCarta = carta.codigo;
    // La identidad propia de esa sucursal: su color y su logo (la carta ya los guarda).
    await dueno.query(
      `update vidriera_publica set color_propio = '#4b2e83', logo_proveedor = 'CLOUDINARY', logo_cuenta = 'demo', logo_id_publico = 'logos/sucursal',
         logo_version = '1700000009', logo_extension = 'png' where id = $1`,
      [carta.id],
    );
    codigoDelPortal = randomBytes(16).toString("base64url");
    const portal = (
      await dueno.query<{ id: string }>(
        `insert into portal_de_empresa (empresa_id, codigo, variante, imagen_proveedor, imagen_cuenta, imagen_id_publico, imagen_version, imagen_extension,
           logo_proveedor, logo_cuenta, logo_id_publico, logo_version, logo_extension)
         values ($1, $2, 'B', 'CLOUDINARY', 'demo', 'portal/fondo', '1700000000', 'jpg', 'CLOUDINARY', 'demo', 'empresa/h', '1700000005', 'png') returning id`,
        [mundo.empresa, codigoDelPortal],
      )
    ).rows[0]?.id as string;
    await dueno.query(
      `insert into portal_tarjeta (portal_id, sucursal_id, empresa_id, orden, visible, nombre, foto_proveedor, foto_cuenta, foto_id_publico, foto_version, foto_extension)
       values ($1, $2, $3, 0, true, 'Casa central', 'CLOUDINARY', 'demo', 'portal/foto', '1700000001', 'jpg')`,
      [portal, sucursal, mundo.empresa],
    );
    // «Costa»: la sucursal CON zona (solo zona, sin tarjeta). «Casa central» queda SIN zona: se ve como tarjeta debajo de la imagen, con su foto, su color y su logo.
    const costa = (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, 'Costa') returning id",
        [mundo.empresa],
      )
    ).rows[0]?.id as string;
    codigoDeLaCartaConZona = (await cartaDeBase(dueno, mundo.empresa, costa, { nombre: "Costa" }))
      .codigo;
    await dueno.query(
      "insert into portal_zona (portal_id, sucursal_id, empresa_id, x, y, ancho, alto, visible) values ($1, $2, $3, 10, 20, 30, 40, true)",
      [portal, costa, mundo.empresa],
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

  it("la B dibuja la imagen con la zona de la sucursal que la tiene y la foto de la tarjeta de la que no, todo desde la dirección propia del portal, sin violar la CSP", async () => {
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
    // La zona (de «Costa») es un enlace con su nombre y está donde se marcó: 10 % de izquierda y 30 % de ancho de la imagen.
    const zona = pagina
      .locator("a[href='/" + codigoDeLaCartaConZona + "'][aria-label='Ver la carta de Costa']")
      .first();
    const cajaZona = await zona.boundingBox();
    const cajaImagen = await imagen.boundingBox();
    expect(cajaZona && cajaImagen).toBeTruthy();
    if (cajaZona === null || cajaImagen === null) return;
    expect((cajaZona.x - cajaImagen.x) / cajaImagen.width).toBeCloseTo(0.1, 1);
    expect(cajaZona.width / cajaImagen.width).toBeCloseTo(0.3, 1);
    // Y se llega con el teclado: el primer foco cae en la zona de «Costa» y el siguiente en la tarjeta de «Casa central».
    const etiquetaDelFoco = () =>
      pagina.evaluate(`(() => document.activeElement?.getAttribute("aria-label"))()`);
    await pagina.keyboard.press("Tab");
    expect(await etiquetaDelFoco()).toBe("Ver la carta de Costa");
    await pagina.keyboard.press("Tab");
    expect(await etiquetaDelFoco()).toBe("Ver la carta de Casa central");
    // La sucursal con zona es SOLO zona (sin tarjeta) y la que no tiene zona es tarjeta debajo de la imagen: las dos siguen alcanzables.
    expect(await pagina.getByRole("link", { name: "Ver la carta de Costa" }).count()).toBe(1);
    expect(await pagina.getByRole("link", { name: "Ver la carta de Casa central" }).count()).toBe(
      1,
    );
    expect(vigilante.tomar()).toEqual([]);
  });

  it("el encabezado lleva el logo de la empresa y la tarjeta de cada sucursal el arco con SU color y SU logo, todo servido desde nuestro dominio", async () => {
    await pagina.goto(url(`/portal/${codigoDelPortal}`));
    const logoDeLaEmpresa = pagina.locator(
      `img[src='/portal/${codigoDelPortal}/logo/1700000005.webp']`,
    );
    await logoDeLaEmpresa.waitFor();
    const logoDeLaSucursal = pagina.locator(`img[src='/${codigoDeLaCarta}/logo/1700000009.webp']`);
    await logoDeLaSucursal.waitFor();
    await pagina.waitForLoadState("networkidle");
    for (const sel of [
      `img[src='/portal/${codigoDelPortal}/logo/1700000005.webp']`,
      `img[src='/${codigoDeLaCarta}/logo/1700000009.webp']`,
    ]) {
      expect(await pagina.evaluate(`(() => document.querySelector("${sel}").naturalWidth)()`)).toBe(
        120,
      );
    }
    // El arco de la tarjeta lleva el color propio de la sucursal (púrpura), puesto por la hoja de estilo con nonce (la CSP no deja `style` en línea).
    const arco = await pagina.evaluate(
      `(() => { const li = document.querySelector("li[class*='pt0']"); return getComputedStyle(li).borderLeftColor; })()`,
    );
    expect(arco).toBe("rgb(75, 46, 131)");
    expect(vigilante.tomar()).toEqual([]);
  });

  it("el logo de la empresa servido: image/webp validada; versión que no es la guardada, 404 sin viaje al proveedor; el logo de la carta sigue por su propia ruta", async () => {
    const r = await pedir(`/portal/${codigoDelPortal}/logo/1700000005.webp`);
    expect(r.status()).toBe(200);
    expect(r.headers()["content-type"]).toBe("image/webp");
    const antes = proveedor.pedidos.length;
    const mala = await pedir(`/portal/${codigoDelPortal}/logo/1699999999.webp`);
    expect(mala.status()).toBe(404);
    expect(proveedor.pedidos).toHaveLength(antes);
    expect((await pedir(`/${codigoDeLaCarta}/logo/1700000009.webp`)).status()).toBe(200);
  });

  it("la imagen servida es image/webp validada y al proveedor salió un viaje por imagen (la memoria evita el resto)", async () => {
    const respuesta = await pedir(`/portal/${codigoDelPortal}/imagen/1700000000.webp`);
    expect(respuesta.status()).toBe(200);
    expect(respuesta.headers()["content-type"]).toBe("image/webp");
    expect(respuesta.headers()["x-content-type-options"]).toBe("nosniff");
    expect(respuesta.headers()["set-cookie"]).toBeUndefined();
    const cuerpo = await respuesta.body();
    expect(cuerpo.subarray(0, 4).toString("latin1")).toBe("RIFF");
    expect(proveedor.pedidos.map((p) => p.ruta).sort()).toEqual(
      [FOTO, IMAGEN, LOGO_DE_LA_EMPRESA, LOGO_DE_LA_CARTA].sort(),
    );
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
    // DEC-CAT-069: el host de este recorrido es de una marca con UNA empresa (dedicado), así que el portal se sirve en la raíz; `/portal/<código>` solo redirige.
    const html = await (await pedir("/")).text();
    expect(html).not.toContain("/imagen/1700000000.webp");
    expect(html).not.toContain("/foto/0/");
    expect(html).toContain("Ver la carta de Casa central");
  });
});
