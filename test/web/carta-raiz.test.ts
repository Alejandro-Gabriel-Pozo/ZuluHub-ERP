import type { Metadata } from "next";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AlcanceDelHost } from "../../src/capacidades/experiencia/puerta";
import type { CartaDeLaLista } from "../../src/puertos/vidriera-publica";

/// <reference path="../../apps/web/ui/css-modules.d.ts" />

/**
 * La raíz de la carta (`/` en un host de carta, P3 del dominio propio): con UNA carta en línea redirige (307) a `/<código>`, con varias lista, sin ninguna o en un host compartido da la 404 neutra.
 * El alcance sale de la PUERTA resuelta para el host del pedido, nunca de un dato del navegador (S2). Las páginas se llaman con una puerta falsa que sabe de hosts de empresa y con una lectura de cartas falsa.
 */
vi.mock("server-only", () => ({}));
const pedidoActual = vi.hoisted(() => ({ encabezados: new Headers() }));
vi.mock("next/headers", () => ({ headers: () => Promise.resolve(pedidoActual.encabezados) }));

const MARCA = "00000e01-0000-4000-8000-0000000000aa";
const EMPRESA = "00000e01-0000-4000-8000-0000000000bb";
const HOST_DE_EMPRESA = "carta.cliente.test";
const HOST_COMPARTIDO = "carta.plataforma.test";
const HOST_DE_MARCA_DE_UNA_EMPRESA = "carta.hotel.test";
const HOST_DE_APP = "app.cliente.test";

const portalPublicado = (codigo: string) => ({
  codigo,
  cuentasDeImagen: [] as string[],
  variante: "A" as const,
  lineaSuperior: "Nuestros locales",
  titulo: "Elegí dónde ir",
  colorEncabezado: null,
  colorPagina: null,
  colorDetras: null,
  logoVisible: false,
  imagen: null,
  logo: null,
  tarjetas: [],
  zonas: [],
});

const estado = vi.hoisted(() => ({
  cartas: [] as readonly CartaDeLaLista[],
  pedidos: [] as AlcanceDelHost[],
  /** El código del portal que sirve la raíz del host (lo decide la lectura pública; acá se simula) o `null`. */
  portal: null as string | null,
  pedidosDeLaRaiz: [] as AlcanceDelHost[],
}));

vi.mock("../../apps/web/servidor/fuente-de-puertas", async () => {
  const { ok: bien } = await import("../../src/primitivas/resultado/resultado");
  return {
    fuenteDePuertas: {
      consultarHost: (host: string, superficie: string) => {
        if (host === HOST_DE_EMPRESA && superficie === "CARTA") {
          return Promise.resolve(
            bien({ marcaId: MARCA, duenio: { tipo: "EMPRESA", empresaId: EMPRESA } }),
          );
        }
        if (host === HOST_DE_MARCA_DE_UNA_EMPRESA && superficie === "CARTA") {
          return Promise.resolve(
            bien({ marcaId: MARCA, duenio: { tipo: "MARCA", empresaUnica: EMPRESA } }),
          );
        }
        if (host === HOST_COMPARTIDO && superficie === "CARTA") {
          return Promise.resolve(bien({ marcaId: MARCA, duenio: { tipo: "MARCA" } }));
        }
        if (host === HOST_DE_APP && superficie === "APP") {
          return Promise.resolve(
            bien({ marcaId: MARCA, duenio: { tipo: "EMPRESA", empresaId: EMPRESA } }),
          );
        }
        return Promise.resolve(bien(null));
      },
      leerMarca: () => Promise.resolve({ nombre: "Hoteles del Sur", tema: {}, hostDeApp: null }),
    },
  };
});
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    portalPublico: () => ({
      codigoDeLaRaiz: (alcance: AlcanceDelHost) => {
        estado.pedidosDeLaRaiz.push(alcance);
        return Promise.resolve(estado.portal);
      },
      // Como el real: solo se sirve el portal que la raíz del host muestra.
      porCodigo: (_alcance: AlcanceDelHost, codigo: string) =>
        Promise.resolve(codigo === estado.portal ? portalPublicado(codigo) : null),
    }),
    vidrieraPublica: () => ({
      porCodigo: () => Promise.resolve(null),
      // Como el real: en un host de la marca, siempre vacío.
      listarDelHost: (alcance: AlcanceDelHost) => {
        estado.pedidos.push(alcance);
        return Promise.resolve(alcance.duenio.tipo === "EMPRESA" ? estado.cartas : []);
      },
    }),
  },
}));

type Modulo = Readonly<{
  default: () => Promise<unknown>;
  generateMetadata: () => Promise<Metadata>;
}>;
const cargar = (): Promise<Modulo> => import(/* @vite-ignore */ "../../apps/web/app/s/carta/page");

const carta = (n: number, extra: Partial<CartaDeLaLista> = {}): CartaDeLaLista => ({
  codigo: `codigo-de-la-carta-numero-${n}-xxxxxxxx`,
  nombreDeDireccion: null,
  nombre: `Carta ${n}`,
  rubro: null,
  lugar: null,
  ...extra,
});

const comoPedido = (host: string): void => {
  pedidoActual.encabezados = new Headers({ host });
};

/** Lo que `notFound()` y `redirect()` lanzan: su `digest` dice cuál fue. */
async function resultado(): Promise<
  | { tipo: "pagina"; pagina: ReactElement }
  | { tipo: "noEncontrada" }
  | { tipo: "redireccion"; digest: string }
> {
  const { default: Pagina } = await cargar();
  try {
    return { tipo: "pagina", pagina: (await Pagina()) as ReactElement };
  } catch (error) {
    const crudo = (error as { digest?: unknown }).digest;
    const digest = typeof crudo === "string" ? crudo : "";
    if (digest.includes("404")) return { tipo: "noEncontrada" };
    if (digest.startsWith("NEXT_REDIRECT")) return { tipo: "redireccion", digest };
    throw error;
  }
}

beforeEach(() => {
  estado.cartas = [];
  estado.pedidos = [];
  estado.portal = null;
  estado.pedidosDeLaRaiz = [];
  vi.stubEnv("VERCEL_ENV", "preview");
});

describe("la raíz de la carta con un portal que se sirve en el host", () => {
  const PORTAL = "codigo-del-portal-xxxxxxxxxxxxxxxx";

  it("DEC-CAT-069: en un host DEDICADO a una empresa el portal se dibuja en la raíz, sin redirección y sin pedir la lista de cartas, aunque haya cartas", async () => {
    estado.portal = PORTAL;
    estado.cartas = [carta(1), carta(2)];
    for (const host of [HOST_DE_EMPRESA, HOST_DE_MARCA_DE_UNA_EMPRESA]) {
      comoPedido(host);
      const r = await resultado();
      expect(r.tipo, host).toBe("pagina");
      if (r.tipo !== "pagina") return;
      const hijos = (r.pagina.props as { children: ReactElement[] }).children;
      expect((hijos[1]?.props as { vista: { titulo: string } }).vista.titulo).toBe(
        "Elegí dónde ir",
      );
    }
    expect(estado.pedidos).toEqual([]);
  });

  it("DEC-CAT-069: un portal que ya no se sirve entre la raíz y la lectura da la 404 neutra, no una página vacía", async () => {
    estado.portal = PORTAL;
    comoPedido(HOST_DE_EMPRESA);
    const composicion = await import("../../apps/web/servidor/composicion");
    const original = composicion.web.portalPublico;
    (composicion.web as { portalPublico: unknown }).portalPublico = () => ({
      codigoDeLaRaiz: () => Promise.resolve(PORTAL),
      porCodigo: () => Promise.resolve(null),
    });
    try {
      expect(await resultado()).toEqual({ tipo: "noEncontrada" });
    } finally {
      (composicion.web as { portalPublico: unknown }).portalPublico = original;
    }
  });

  it("en el host compartido de la marca: con un portal, SIGUE el 307 temporal a /portal/<código> (el código es necesario); sin portal, la 404 de siempre", async () => {
    estado.portal = PORTAL;
    comoPedido(HOST_COMPARTIDO);
    const r = await resultado();
    expect(r.tipo).toBe("redireccion");
    if (r.tipo === "redireccion") {
      expect(r.digest).toContain(`/portal/${PORTAL}`);
      expect(r.digest).toContain("307");
    }
    estado.portal = null;
    expect(await resultado()).toEqual({ tipo: "noEncontrada" });
  });

  it("la lectura recibe el alcance de la puerta (marca y dueño), nunca un dato del navegador; un host que no es de carta ni la consulta", async () => {
    comoPedido(HOST_COMPARTIDO);
    await resultado();
    expect(estado.pedidosDeLaRaiz).toHaveLength(1);
    expect(estado.pedidosDeLaRaiz[0]).toMatchObject({ marcaId: MARCA, duenio: { tipo: "MARCA" } });
    estado.pedidosDeLaRaiz = [];
    for (const host of [HOST_DE_APP, "desconocido.test"]) {
      comoPedido(host);
      expect(await resultado()).toEqual({ tipo: "noEncontrada" });
    }
    expect(estado.pedidosDeLaRaiz).toEqual([]);
  });
});

describe("la raíz de la carta en un host de carta", () => {
  it("sin ninguna carta en línea: la 404 neutra", async () => {
    comoPedido(HOST_DE_EMPRESA);
    expect(await resultado()).toEqual({ tipo: "noEncontrada" });
  });

  it("con UNA carta: redirección 307 temporal a /<código>, sin lista", async () => {
    estado.cartas = [carta(1)];
    comoPedido(HOST_DE_EMPRESA);
    const r = await resultado();
    expect(r.tipo).toBe("redireccion");
    if (r.tipo !== "redireccion") return;
    expect(r.digest).toContain(`/${carta(1).codigo}`);
    expect(r.digest).toContain("307");
  });

  it("DEC-CAT-052: con UNA carta que tiene nombre de dirección, la redirección va a /<nombre>", async () => {
    estado.cartas = [carta(1, { nombreDeDireccion: "los-miches" })];
    comoPedido(HOST_DE_EMPRESA);
    const r = await resultado();
    expect(r.tipo).toBe("redireccion");
    if (r.tipo !== "redireccion") return;
    expect(r.digest).toContain("/los-miches");
    expect(r.digest).not.toContain(carta(1).codigo);
  });

  it("con VARIAS: la lista, con el nombre, el rubro y el lugar de cada una, bajo el nombre de la marca", async () => {
    estado.cartas = [
      carta(1, { rubro: "Cafetería", lugar: "Av. Belgrano 412" }),
      carta(2),
      carta(3, { lugar: "Neuquén" }),
    ];
    comoPedido(HOST_DE_EMPRESA);
    const r = await resultado();
    expect(r.tipo).toBe("pagina");
    if (r.tipo !== "pagina") return;
    const props = r.pagina.props as { titulo: string; children: ReactElement };
    expect(props.titulo).toBe("Hoteles del Sur");
    const lista = props.children.props as {
      cartas: readonly CartaDeLaLista[];
      rutaDe: (carta: CartaDeLaLista) => string;
    };
    expect(lista.cartas).toEqual(estado.cartas);
    expect(lista.rutaDe(carta(9, { codigo: "abc" }))).toBe("/abc");
    // DEC-CAT-052: la que tiene nombre de dirección enlaza a él.
    expect(lista.rutaDe(carta(9, { nombreDeDireccion: "los-miches" }))).toBe("/los-miches");
  });

  it("el alcance es el de la puerta del host (marca y dueño), nunca un dato del navegador", async () => {
    estado.cartas = [carta(1), carta(2)];
    comoPedido(HOST_DE_EMPRESA);
    await resultado();
    expect(estado.pedidos).toHaveLength(1);
    expect(estado.pedidos[0]).toMatchObject({
      marcaId: MARCA,
      duenio: { tipo: "EMPRESA", empresaId: EMPRESA },
    });
  });

  it("el host compartido (dueño: la marca) da la 404 neutra aunque haya cartas: no lista cartas ajenas", async () => {
    estado.cartas = [carta(1), carta(2)];
    comoPedido(HOST_COMPARTIDO);
    expect(await resultado()).toEqual({ tipo: "noEncontrada" });
    expect(estado.pedidos[0]?.duenio).toEqual({ tipo: "MARCA" });
  });

  it("un host que no es de carta (aplicación, desconocido) da la 404 sin ni buscar las cartas", async () => {
    estado.cartas = [carta(1), carta(2)];
    for (const host of [HOST_DE_APP, "desconocido.test"]) {
      comoPedido(host);
      expect(await resultado(), host).toEqual({ tipo: "noEncontrada" });
    }
    expect(estado.pedidos).toEqual([]);
  });

  it("la lista de cartas, la 404 y la redirección a la carta llevan los mismos metadatos que la carta que no está: noindex", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    const { generateMetadata } = await cargar();
    for (const cartas of [[], [carta(1)], [carta(1), carta(2)]]) {
      estado.cartas = cartas;
      comoPedido(HOST_DE_EMPRESA);
      expect(await generateMetadata(), String(cartas.length)).toEqual(SIN_INDEXAR);
    }
  });

  it("un fallo de la lectura NO se disfraza de lista vacía: se propaga", async () => {
    const composicion = await import("../../apps/web/servidor/composicion");
    const original = composicion.web.vidrieraPublica;
    (composicion.web as { vidrieraPublica: unknown }).vidrieraPublica = () => ({
      listarDelHost: () => Promise.reject(new Error("base caída")),
    });
    try {
      comoPedido(HOST_DE_EMPRESA);
      await expect(resultado()).rejects.toThrow("base caída");
    } finally {
      (composicion.web as { vidrieraPublica: unknown }).vidrieraPublica = original;
    }
  });
});

const SIN_INDEXAR = { robots: { index: false, follow: false } };

describe("DEC-CAT-069: la meta de la raíz es noindex salvo en la rama que dibuja el portal de un host dedicado", () => {
  const PORTAL = "codigo-del-portal-xxxxxxxxxxxxxxxx";
  const metadatos = async (host: string): Promise<Metadata> => {
    comoPedido(host);
    return (await cargar()).generateMetadata();
  };

  it("la rama del portal (host dedicado, producción): index, canónica en la raíz y título «Cartas de {sitio}»", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    estado.portal = PORTAL;
    for (const host of [HOST_DE_EMPRESA, HOST_DE_MARCA_DE_UNA_EMPRESA]) {
      const m = await metadatos(host);
      expect(m.robots, host).toEqual({ index: true, follow: true });
      expect(m.alternates?.canonical, host).toBe(`https://${host}/`);
      expect(m.title, host).toBe("Cartas de Hoteles del Sur");
    }
  });

  it("violación inyectada: cada otra rama hereda noindex (host compartido, fuera de producción, sin portal, portal que no se sirve)", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    estado.portal = PORTAL;
    expect(await metadatos(HOST_COMPARTIDO), "compartido").toEqual(SIN_INDEXAR);
    vi.stubEnv("VERCEL_ENV", "preview");
    expect((await metadatos(HOST_DE_EMPRESA)).robots, "fuera de producción").toEqual(
      SIN_INDEXAR.robots,
    );
    vi.stubEnv("VERCEL_ENV", "production");
    estado.portal = null;
    expect(await metadatos(HOST_DE_EMPRESA), "sin portal").toEqual(SIN_INDEXAR);
    estado.portal = PORTAL;
    const composicion = await import("../../apps/web/servidor/composicion");
    const original = composicion.web.portalPublico;
    (composicion.web as { portalPublico: unknown }).portalPublico = () => ({
      codigoDeLaRaiz: () => Promise.resolve(PORTAL),
      porCodigo: () => Promise.resolve(null),
    });
    try {
      expect(await metadatos(HOST_DE_EMPRESA), "no se sirve").toEqual(SIN_INDEXAR);
    } finally {
      (composicion.web as { portalPublico: unknown }).portalPublico = original;
    }
  });
});
