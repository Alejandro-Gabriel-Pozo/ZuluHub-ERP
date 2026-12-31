import { randomBytes } from "node:crypto";
import { chromium, type Browser, type BrowserContext } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { cartaDeBase } from "../integracion/carta-publica-apoyo";
import {
  crearDominio,
  crearDominioDeEmpresa,
  crearMundoDeMarca,
} from "../integracion/marcas-apoyo";
import { levantarFachadaHttps, type FachadaHttps } from "./apoyo/fachada-https";
import { armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";

/**
 * LA RAÍZ DE LA CARTA (P3 del dominio propio), de punta a punta en la app REAL construida: `/` en el host de carta DEDICADO a una empresa redirige (307) a la única carta en línea, lista
 * las que hay si son varias y da la 404 neutra si no hay ninguna; con un portal que se sirve (DEC-CAT-069) lo dibuja en la raíz, sin redirigir y sin el código en la dirección, y `/portal/<código>` pasa (308) a `/` (el host compartido sigue en 307 a `/portal/<código>`); en el host de carta COMPARTIDO de la marca (dueño: la marca) y sin portal da siempre la 404 neutra. El alcance lo pone la puerta del host.
 */
const base = inject("baseDePruebas");
const HOST_DE_LA_EMPRESA = "carta.cliente.localhost";
const HOST_COMPARTIDO = "carta.zulupan.localhost";
const HOST_NUEVO_COMPARTIDO = "carta.compartida.localhost";

describe.skipIf(base === null)("recorrido de la raíz de la carta", () => {
  let mundo: MundoDelRecorrido;
  let fachadaDeLaEmpresa: FachadaHttps;
  let fachadaCompartida: FachadaHttps;
  let fachadaNuevaCompartida: FachadaHttps | undefined;
  let navegador: Browser;
  let contexto: BrowserContext;
  let uno: { id: string; codigo: string };
  let dos: { id: string; codigo: string };

  // Node no resuelve `*.localhost`: se llega por 127.0.0.1 con el `Host` del host de carta, que es lo que mira la puerta. Sin seguir redirecciones: se mira el 307.
  const pedirRaiz = (host: string, puerto: number) =>
    contexto.request.get(`https://127.0.0.1:${puerto}/`, {
      headers: { host: `${host}:${puerto}` },
      maxRedirects: 0,
    });
  const raizDeLaEmpresa = () => pedirRaiz(HOST_DE_LA_EMPRESA, fachadaDeLaEmpresa.puerto);
  // El portal de la empresa del recorrido (la tabla es de solo agregar: se crea una vez y se reusa).
  let codigoDelPortal: string | null = null;
  const portalDeLaEmpresa = async (): Promise<string> => {
    if (codigoDelPortal !== null) return codigoDelPortal;
    const codigo = randomBytes(16).toString("base64url");
    await mundo.mundo.dueno.query(
      "insert into portal_de_empresa (empresa_id, codigo, variante, titulo, color_encabezado) values ($1, $2, 'A', 'Elegí dónde ir', '#1f4e79')",
      [mundo.empresa, codigo],
    );
    codigoDelPortal = codigo;
    return codigo;
  };
  const estadoDeLaCarta = (id: string, estado: string) =>
    mundo.mundo.dueno.query("update vidriera_publica set estado = $2 where id = $1", [id, estado]);

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "vidriera"],
      perillas: { vidriera_por_qr: { tipo: "INTERRUPTOR", encendida: true } },
      activarModulosEnDesarrollo: true,
    });
    const dueno = mundo.mundo.dueno;
    await crearDominioDeEmpresa(dueno, mundo.empresa, {
      host: HOST_DE_LA_EMPRESA,
      superficie: "CARTA",
    });
    await crearDominio(dueno, mundo.mundo.marcaA, {
      host: HOST_COMPARTIDO,
      superficie: "CARTA",
      canonico: true,
    });
    fachadaDeLaEmpresa = await levantarFachadaHttps(HOST_DE_LA_EMPRESA, mundo.app.puerto);
    fachadaCompartida = await levantarFachadaHttps(HOST_COMPARTIDO, mundo.app.puerto);
    const { rows } = await dueno.query<{ id: string }>(
      "select id from sucursal where empresa_id = $1 order by id limit 1",
      [mundo.empresa],
    );
    const segunda = await dueno.query<{ id: string }>(
      "insert into sucursal (empresa_id, nombre) values ($1, 'Varvarco') returning id",
      [mundo.empresa],
    );
    uno = await cartaDeBase(dueno, mundo.empresa, rows[0]?.id as string, {
      nombre: "Restaurante Uno",
    });
    dos = await cartaDeBase(dueno, mundo.empresa, segunda.rows[0]?.id as string, {
      nombre: "Pileta Dos",
    });
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
    contexto = await navegador.newContext({ ignoreHTTPSErrors: true });
  });
  afterAll(async () => {
    await navegador?.close();
    await fachadaNuevaCompartida?.cerrar();
    await fachadaCompartida?.cerrar();
    await fachadaDeLaEmpresa?.cerrar();
    await mundo?.cerrar();
  });

  it("con VARIAS cartas en línea: la lista, con un enlace a /<código> por carta, sin indexar y sin guardar", async () => {
    const r = await raizDeLaEmpresa();
    expect(r.status()).toBe(200);
    expect(r.headers()["cache-control"]).toBe("private, no-store");
    const html = await r.text();
    expect(html).toContain("Restaurante Uno");
    expect(html).toContain("Pileta Dos");
    expect(html).toContain(`href="/${uno.codigo}"`);
    expect(html).toContain(`href="/${dos.codigo}"`);
    expect(html).toMatch(/<meta name="robots" content="noindex, nofollow"/);
  });

  it("con UNA sola en línea: redirección 307 temporal a /<código>", async () => {
    await estadoDeLaCarta(dos.id, "FUERA_DE_LINEA");
    try {
      const r = await raizDeLaEmpresa();
      expect(r.status()).toBe(307);
      expect(r.headers()["location"]).toBe(`/${uno.codigo}`);
    } finally {
      await estadoDeLaCarta(dos.id, "EN_LINEA");
    }
  });

  it("sin ninguna en línea: la 404 neutra, igual que un código inventado", async () => {
    await estadoDeLaCarta(uno.id, "FUERA_DE_LINEA");
    await estadoDeLaCarta(dos.id, "FUERA_DE_LINEA");
    try {
      expect((await raizDeLaEmpresa()).status()).toBe(404);
    } finally {
      await estadoDeLaCarta(uno.id, "EN_LINEA");
      await estadoDeLaCarta(dos.id, "EN_LINEA");
    }
  });

  it("el host compartido de la marca NO lista cartas ajenas: la 404 neutra aunque haya cartas en línea", async () => {
    const r = await pedirRaiz(HOST_COMPARTIDO, fachadaCompartida.puerto);
    expect(r.status()).toBe(404);
    const html = await r.text();
    expect(html).not.toContain("Restaurante Uno");
    expect(html).not.toContain(uno.codigo);
  });

  it("el navegador sigue el 307 y llega a la carta (200)", async () => {
    await estadoDeLaCarta(dos.id, "FUERA_DE_LINEA");
    try {
      const pagina = await contexto.newPage();
      const r = await pagina.goto(`https://${HOST_DE_LA_EMPRESA}:${fachadaDeLaEmpresa.puerto}/`);
      expect(r?.status()).toBe(200);
      expect(new URL(pagina.url()).pathname).toBe(`/${uno.codigo}`);
      await pagina.close();
    } finally {
      await estadoDeLaCarta(dos.id, "EN_LINEA");
    }
  });

  it("DEC-CAT-069: con un portal que se sirve, la raíz del host dedicado ES el portal (200, sin redirección) y /portal/<código> pasa (308) a la raíz", async () => {
    const codigo = await portalDeLaEmpresa();
    // Los hosts de este recorrido: el de la empresa es dedicado. El de la marca también lo es mientras la marca tenga UNA empresa (el siguiente caso la vuelve compartida).
    const raiz = await raizDeLaEmpresa();
    expect(raiz.status()).toBe(200);
    expect(await raiz.text()).toContain("Elegí dónde ir");
    const vieja = await contexto.request.get(
      `https://127.0.0.1:${fachadaDeLaEmpresa.puerto}/portal/${codigo}`,
      {
        headers: { host: `${HOST_DE_LA_EMPRESA}:${fachadaDeLaEmpresa.puerto}` },
        maxRedirects: 0,
      },
    );
    expect(vieja.status()).toBe(308);
    expect(vieja.headers()["location"]).toBe("/");
    const pagina = await contexto.newPage();
    await pagina.goto(
      `https://${HOST_DE_LA_EMPRESA}:${fachadaDeLaEmpresa.puerto}/portal/${codigo}`,
    );
    expect(new URL(pagina.url()).pathname).toBe("/");
    expect(await pagina.getByRole("heading", { level: 1 }).textContent()).toBe("Elegí dónde ir");
    await pagina.close();
  });

  // Este caso va ÚLTIMO: suma una segunda empresa a la marca (no se borra: las empresas no se borran) y desde ahí sus hosts dejan de ser dedicados. La puerta guarda cada host resuelto hasta 60 s
  // (`armarResolverDePuerta`): `HOST_COMPARTIDO` ya se pidió en los casos de arriba y seguiría «de una empresa» en esa caché, así que el caso usa un host NUEVO (nunca pedido) de la misma marca.
  it("DEC-CAT-069: el host COMPARTIDO (marca con varias empresas) sigue como siempre: 307 temporal a /portal/<código>, y /portal/<código> se sirve", async () => {
    const dueno = mundo.mundo.dueno;
    const codigo = await portalDeLaEmpresa();
    await crearMundoDeMarca(dueno, { marca: mundo.mundo.marcaA });
    await crearDominio(dueno, mundo.mundo.marcaA, {
      host: HOST_NUEVO_COMPARTIDO,
      superficie: "CARTA",
    });
    fachadaNuevaCompartida = await levantarFachadaHttps(HOST_NUEVO_COMPARTIDO, mundo.app.puerto);
    const compartida = await pedirRaiz(HOST_NUEVO_COMPARTIDO, fachadaNuevaCompartida.puerto);
    expect(compartida.status()).toBe(307);
    expect(compartida.headers()["location"]).toBe(`/portal/${codigo}`);
    const servido = await contexto.request.get(
      `https://127.0.0.1:${fachadaNuevaCompartida.puerto}/portal/${codigo}`,
      {
        headers: { host: `${HOST_NUEVO_COMPARTIDO}:${fachadaNuevaCompartida.puerto}` },
        maxRedirects: 0,
      },
    );
    expect(servido.status()).toBe(200);
  });
});
