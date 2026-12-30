import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AlcanceDelHost } from "../../src/capacidades/experiencia/puerta";
import type { CartaDeLaLista } from "../../src/puertos/vidriera-publica";

/**
 * `robots.txt` y `sitemap.xml` por host (DEC-CAT-050), llamando a las rutas reales con una puerta falsa que sabe de un host DEDICADO a una empresa, el COMPARTIDO de la marca y uno de la app.
 * Previene: (1) que el host compartido, la app o un despliegue que no es de producción se abran a los buscadores; (2) que el mapa de un host liste cartas que la lectura no devolvió para ESE host
 * (el alcance que se pide es siempre el de la puerta resuelta, nunca un dato del pedido). Que la lectura misma no traiga cartas de otra empresa lo cubren `test/integracion/carta-publica-raiz-hosts.test.ts`
 * y `test/integracion/portal-raiz.test.ts` contra la base real.
 */
vi.mock("server-only", () => ({}));
const pedidoActual = vi.hoisted(() => ({ encabezados: new Headers() }));
vi.mock("next/headers", () => ({ headers: () => Promise.resolve(pedidoActual.encabezados) }));

const MARCA = "00000e01-0000-4000-8000-0000000000aa";
const EMPRESA_A = "00000e01-0000-4000-8000-0000000000bb";
const HOST_DE_A = "carta.cliente-a.test";
const HOST_COMPARTIDO = "carta.plataforma.test";
/** El dominio propio que el alta del cliente dedicado registró a nombre de su MARCA (como el hotel cliente), con una sola empresa (DEC-CAT-051). */
const HOST_DE_MARCA_DE_A = "carta.marca-de-a.test";
const MARCA_DE_A = "00000e01-0000-4000-8000-0000000000dd";
const HOST_DE_APP = "app.cliente-a.test";
const HOST_DE_LANDING = "www.plataforma.test";

type Estado = {
  /** Lo que la lectura devuelve, por empresa dueña del host (como el real: el host compartido no lista nada). */
  cartasPorEmpresa: Record<string, readonly CartaDeLaLista[]>;
  portalPorEmpresa: Record<string, string>;
  portalDeLaMarca: string | null;
  pedidos: AlcanceDelHost[];
};
const estado: Estado = vi.hoisted((): Estado => ({
  cartasPorEmpresa: {},
  portalPorEmpresa: {},
  portalDeLaMarca: null,
  pedidos: [],
}));

vi.mock("../../apps/web/servidor/fuente-de-puertas", async () => {
  const { ok: bien } = await import("../../src/primitivas/resultado/resultado");
  return {
    fuenteDePuertas: {
      consultarHost: (host: string, superficie: string) => {
        if (host === HOST_DE_A && superficie === "CARTA") {
          return Promise.resolve(
            bien({ marcaId: MARCA, duenio: { tipo: "EMPRESA", empresaId: EMPRESA_A } }),
          );
        }
        if (host === HOST_DE_MARCA_DE_A && superficie === "CARTA") {
          return Promise.resolve(
            bien({ marcaId: MARCA_DE_A, duenio: { tipo: "MARCA", empresaUnica: EMPRESA_A } }),
          );
        }
        if (host === HOST_COMPARTIDO && superficie === "CARTA") {
          return Promise.resolve(bien({ marcaId: MARCA, duenio: { tipo: "MARCA" } }));
        }
        if (host === HOST_DE_APP && superficie === "APP") {
          return Promise.resolve(bien({ marcaId: MARCA, duenio: { tipo: "MARCA" } }));
        }
        if (host === HOST_DE_LANDING && superficie === "LANDING") {
          return Promise.resolve(bien({ marcaId: MARCA, duenio: { tipo: "MARCA" } }));
        }
        return Promise.resolve(bien(null));
      },
      leerMarca: () => Promise.resolve({ nombre: "Hoteles del Sur", tema: {}, hostDeApp: null }),
    },
  };
});

const empresaDe = (alcance: AlcanceDelHost): string | null =>
  alcance.duenio.tipo === "EMPRESA" ? alcance.duenio.empresaId : null;

vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    portalPublico: () => ({
      codigoDeLaRaiz: (alcance: AlcanceDelHost) => {
        estado.pedidos.push(alcance);
        const empresa = empresaDe(alcance);
        return Promise.resolve(
          empresa === null ? estado.portalDeLaMarca : (estado.portalPorEmpresa[empresa] ?? null),
        );
      },
    }),
    vidrieraPublica: () => ({
      listarDelHost: (alcance: AlcanceDelHost) => {
        estado.pedidos.push(alcance);
        const empresa = empresaDe(alcance);
        return Promise.resolve(empresa === null ? [] : (estado.cartasPorEmpresa[empresa] ?? []));
      },
    }),
  },
}));

type Ruta = Readonly<{ GET: () => Promise<Response> }>;
const ruta = (camino: string): Promise<Ruta> =>
  import(/* @vite-ignore */ `../../apps/web/app/s/${camino}/route`) as Promise<Ruta>;

const pedir = async (host: string, camino: string): Promise<Response> => {
  pedidoActual.encabezados = new Headers({ host });
  return (await ruta(camino)).GET();
};

const carta = (codigo: string, nombreDeDireccion: string | null = null): CartaDeLaLista => ({
  codigo,
  nombreDeDireccion,
  nombre: `Carta ${codigo}`,
  rubro: null,
  lugar: null,
});

const CODIGO_A1 = "codigoDeLaCartaA1xxxxxxxxx";
const CODIGO_A2 = "codigoDeLaCartaA2xxxxxxxxx";
const CODIGO_B = "codigoDeLaCartaBxxxxxxxxxx";
const PORTAL_A = "codigoDelPortalAxxxxxxxxx";

beforeEach(() => {
  estado.cartasPorEmpresa = {
    [EMPRESA_A]: [carta(CODIGO_A1), carta(CODIGO_A2)],
    "00000e01-0000-4000-8000-0000000000cc": [carta(CODIGO_B)],
  };
  estado.portalPorEmpresa = { [EMPRESA_A]: PORTAL_A };
  estado.portalDeLaMarca = "codigoDelPortalDeLaMarcaxx";
  estado.pedidos = [];
  vi.stubEnv("VERCEL_ENV", "production");
});

describe("robots.txt por host", () => {
  it("el dominio propio de una empresa en producción: Allow y Sitemap con su propio host", async () => {
    const r = await pedir(HOST_DE_A, "carta/robots.txt");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(await r.text()).toBe(
      `User-agent: *\nAllow: /\nSitemap: https://${HOST_DE_A}/sitemap.xml\n`,
    );
  });

  it("violación inyectada: el host compartido, la app y un host que no es de carta son Disallow total", async () => {
    const CERRADO = "User-agent: *\nDisallow: /\n";
    expect(await (await pedir(HOST_COMPARTIDO, "carta/robots.txt")).text()).toBe(CERRADO);
    expect(await (await pedir(HOST_DE_APP, "app/robots.txt")).text()).toBe(CERRADO);
    // Un host de carta pedido por la ruta de la app (o uno desconocido) no se resuelve como APP: cerrado.
    expect(await (await pedir(HOST_DE_A, "app/robots.txt")).text()).toBe(CERRADO);
    expect(await (await pedir("desconocido.test", "carta/robots.txt")).text()).toBe(CERRADO);
  });

  it("violación inyectada: fuera de producción, ni el dominio propio se abre", async () => {
    for (const valor of ["preview", "development", ""]) {
      vi.stubEnv("VERCEL_ENV", valor);
      expect(await (await pedir(HOST_DE_A, "carta/robots.txt")).text(), valor).toBe(
        "User-agent: *\nDisallow: /\n",
      );
    }
  });

  it("la landing en producción conserva su regla de siempre (indexable), sin mapa", async () => {
    expect(await (await pedir(HOST_DE_LANDING, "landing/robots.txt")).text()).toBe(
      "User-agent: *\nAllow: /\n",
    );
  });
});

describe("DEC-CAT-051: el dominio de una marca de cliente con una sola empresa", () => {
  it("robots.txt con Allow y Sitemap de su propio host", async () => {
    expect(await (await pedir(HOST_DE_MARCA_DE_A, "carta/robots.txt")).text()).toBe(
      `User-agent: *\nAllow: /\nSitemap: https://${HOST_DE_MARCA_DE_A}/sitemap.xml\n`,
    );
  });

  it("el mapa lista las cartas de SU única empresa, pedidas con la marca del host y esa empresa", async () => {
    estado.portalDeLaMarca = null;
    const xml = await (await pedir(HOST_DE_MARCA_DE_A, "carta/sitemap.xml")).text();
    const direcciones = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]);
    expect(direcciones).toEqual([
      `https://${HOST_DE_MARCA_DE_A}/${CODIGO_A1}`,
      `https://${HOST_DE_MARCA_DE_A}/${CODIGO_A2}`,
    ]);
    expect(xml).not.toContain(CODIGO_B);
    // El portal se pide con la puerta tal cual (marca del host); las cartas, acotadas a la única empresa dentro de ESA marca.
    expect(estado.pedidos.map((a) => ({ marcaId: a.marcaId, duenio: a.duenio }))).toEqual([
      { marcaId: MARCA_DE_A, duenio: { tipo: "MARCA", empresaUnica: EMPRESA_A } },
      { marcaId: MARCA_DE_A, duenio: { tipo: "EMPRESA", empresaId: EMPRESA_A } },
    ]);
  });

  it("violación inyectada: fuera de producción sigue cerrado", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(await (await pedir(HOST_DE_MARCA_DE_A, "carta/robots.txt")).text()).toBe(
      "User-agent: *\nDisallow: /\n",
    );
    expect((await pedir(HOST_DE_MARCA_DE_A, "carta/sitemap.xml")).status).toBe(404);
  });
});

describe("sitemap.xml por host", () => {
  it("DEC-CAT-052: una carta con nombre de dirección figura con /<nombre>; la que no tiene, con el código", async () => {
    estado.cartasPorEmpresa = { [EMPRESA_A]: [carta(CODIGO_A1, "los-miches"), carta(CODIGO_A2)] };
    const xml = await (await pedir(HOST_DE_A, "carta/sitemap.xml")).text();
    const direcciones = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]);
    expect(direcciones).toEqual([
      `https://${HOST_DE_A}/`,
      `https://${HOST_DE_A}/los-miches`,
      `https://${HOST_DE_A}/${CODIGO_A2}`,
    ]);
    expect(xml).not.toContain(CODIGO_A1);
  });

  it("el dominio propio de A lista SOLO el portal y las cartas de A, con su canónica y sin productos", async () => {
    const r = await pedir(HOST_DE_A, "carta/sitemap.xml");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("application/xml; charset=utf-8");
    const xml = await r.text();
    const direcciones = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]);
    expect(direcciones).toEqual([
      `https://${HOST_DE_A}/`,
      `https://${HOST_DE_A}/${CODIGO_A1}`,
      `https://${HOST_DE_A}/${CODIGO_A2}`,
    ]);
    // Violación inyectada: la carta de otra empresa (la lectura la tiene) nunca aparece en el mapa de A, y el código del portal tampoco (DEC-CAT-069: en un host dedicado el portal es `/`).
    expect(xml).not.toContain(CODIGO_B);
    expect(xml).not.toContain(PORTAL_A);
    // El alcance pedido es el de la puerta del host, entero: la marca y la empresa dueña.
    expect(estado.pedidos).toHaveLength(2);
    for (const alcance of estado.pedidos) {
      expect(alcance.marcaId).toBe(MARCA);
      expect(alcance.duenio).toEqual({ tipo: "EMPRESA", empresaId: EMPRESA_A });
    }
  });

  it("violación inyectada: el host compartido no tiene mapa (404) y no lee nada, aunque la marca tenga portal", async () => {
    const r = await pedir(HOST_COMPARTIDO, "carta/sitemap.xml");
    expect(r.status).toBe(404);
    expect(await r.text()).toBe("");
    expect(estado.pedidos).toEqual([]);
  });

  it("fuera de producción o en un host que no se resuelve como carta: 404 y sin lecturas", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    expect((await pedir(HOST_DE_A, "carta/sitemap.xml")).status).toBe(404);
    vi.stubEnv("VERCEL_ENV", "production");
    expect((await pedir(HOST_DE_APP, "carta/sitemap.xml")).status).toBe(404);
    expect((await pedir("desconocido.test", "carta/sitemap.xml")).status).toBe(404);
    expect(estado.pedidos).toEqual([]);
  });

  it("sin portal ni cartas, un mapa vacío pero válido", async () => {
    estado.cartasPorEmpresa = {};
    estado.portalPorEmpresa = {};
    const xml = await (await pedir(HOST_DE_A, "carta/sitemap.xml")).text();
    expect(xml).toContain("</urlset>");
    expect(xml).not.toContain("<url>");
  });
});
