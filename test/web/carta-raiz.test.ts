import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AlcanceDelHost } from "../../src/capacidades/experiencia/puerta";
import type { CartaDeLaLista } from "../../src/puertos/vidriera-publica";
import type { PortalPublicado } from "../../src/puertos/portal-publico";

/// <reference path="../../apps/web/ui/css-modules.d.ts" />

/**
 * La raíz de la carta (`/` en un host de carta, P3 del dominio propio): con un portal que se sirve lo MUESTRA (sin 307, canónica `/portal/<código>`, nunca indexada); con UNA carta en línea redirige
 * (307) a `/<código>`, con varias lista, sin ninguna o en un host compartido da la 404 neutra.
 * El alcance sale de la PUERTA resuelta para el host del pedido, nunca de un dato del navegador (S2). Las páginas se llaman con una puerta falsa que sabe de hosts de empresa y con una lectura de cartas falsa.
 */
vi.mock("server-only", () => ({}));
const pedidoActual = vi.hoisted(() => ({ encabezados: new Headers() }));
vi.mock("next/headers", () => ({ headers: () => Promise.resolve(pedidoActual.encabezados) }));

const MARCA = "00000e01-0000-4000-8000-0000000000aa";
const EMPRESA = "00000e01-0000-4000-8000-0000000000bb";
const HOST_DE_EMPRESA = "carta.cliente.test";
const HOST_COMPARTIDO = "carta.plataforma.test";
const HOST_DE_APP = "app.cliente.test";

const estado = vi.hoisted(() => ({
  cartas: [] as readonly CartaDeLaLista[],
  pedidos: [] as AlcanceDelHost[],
  /** El código del portal que sirve la raíz del host (lo decide la lectura pública; acá se simula) o `null`. */
  portal: null as string | null,
  pedidosDeLaRaiz: [] as AlcanceDelHost[],
  /** Las lecturas del portal por código: (alcance, código). */
  pedidosDelPortal: [] as [AlcanceDelHost, string][],
  /** Lo que devuelve la lectura del portal por código (`null`: no se sirve, p. ej. se despublicó entre las dos lecturas). */
  publicado: null as PortalPublicado | null,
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
      porCodigo: (alcance: AlcanceDelHost, codigo: string) => {
        estado.pedidosDelPortal.push([alcance, codigo]);
        return Promise.resolve(estado.publicado);
      },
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

type Metadatos = Readonly<{
  robots?: unknown;
  title?: unknown;
  alternates?: { canonical?: unknown };
}>;
type Modulo = Readonly<{
  default: () => Promise<unknown>;
  generateMetadata: () => Promise<Metadatos>;
}>;
const cargar = (): Promise<Modulo> =>
  import(/* @vite-ignore */ "../../apps/web/app/s/carta/page") as Promise<Modulo>;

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
  estado.pedidosDelPortal = [];
  estado.publicado = null;
  vi.stubEnv("VERCEL_ENV", "preview");
});

describe("la raíz de la carta con un portal que se sirve en el host", () => {
  const PORTAL = "codigo-del-portal-xxxxxxxxxxxxxxxx";

  const publicado = (codigo: string): PortalPublicado => ({
    codigo,
    cuentasDeImagen: [],
    variante: "A",
    lineaSuperior: null,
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

  /** Lo que se pinta: el `<style>` de la marca y la pantalla del portal, sin redirección. */
  const pantallaDelPortal = (pagina: ReactElement): ReactElement => {
    const hijos = (pagina.props as { children: readonly (ReactElement | null)[] }).children;
    const pantalla = hijos.find(
      (h): h is ReactElement =>
        h !== null && typeof h.props === "object" && h.props !== null && "vista" in h.props,
    );
    if (pantalla === undefined) throw new Error("la raíz no pintó la pantalla del portal");
    return pantalla;
  };

  it("el portal MANDA sobre la lista de cartas: la raíz lo MUESTRA sin redirigir (antes 307), aunque haya cartas", async () => {
    estado.portal = PORTAL;
    estado.publicado = publicado(PORTAL);
    estado.cartas = [carta(1), carta(2)];
    comoPedido(HOST_DE_EMPRESA);
    const r = await resultado();
    expect(r.tipo).toBe("pagina");
    if (r.tipo !== "pagina") return;
    const vista = (pantallaDelPortal(r.pagina).props as { vista: { titulo: string } }).vista;
    expect(vista.titulo).toBe("Elegí dónde ir");
    // Se leyó EL portal de la raíz, con el alcance de la puerta; no llegó a pedir la lista de cartas: el portal decidió antes.
    expect(estado.pedidosDelPortal).toHaveLength(1);
    expect(estado.pedidosDelPortal[0]?.[1]).toBe(PORTAL);
    expect(estado.pedidosDelPortal[0]?.[0]).toMatchObject({
      marcaId: MARCA,
      duenio: { tipo: "EMPRESA", empresaId: EMPRESA },
    });
    expect(estado.pedidos).toEqual([]);
  });

  it("si el portal de la raíz deja de servirse entre las dos lecturas: la 404 neutra (lo mismo que daba el 307 al llegar)", async () => {
    estado.portal = PORTAL;
    estado.publicado = null;
    estado.cartas = [carta(1)];
    comoPedido(HOST_DE_EMPRESA);
    expect(await resultado()).toEqual({ tipo: "noEncontrada" });
    expect(estado.pedidos).toEqual([]);
  });

  it("en el host compartido de la marca (el del hotel): con un portal, lo muestra; sin portal, la 404 de siempre", async () => {
    estado.portal = PORTAL;
    estado.publicado = publicado(PORTAL);
    comoPedido(HOST_COMPARTIDO);
    const r = await resultado();
    expect(r.tipo).toBe("pagina");
    estado.portal = null;
    expect(await resultado()).toEqual({ tipo: "noEncontrada" });
  });

  it("metadatos con portal: los del portal, con canónica /portal/<código> (la que se indexa) y la raíz SIN indexar", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    estado.portal = PORTAL;
    estado.publicado = publicado(PORTAL);
    comoPedido(HOST_DE_EMPRESA);
    const { generateMetadata } = await cargar();
    const m = await generateMetadata();
    expect(m.robots).toEqual({ index: false, follow: false });
    expect(m.alternates?.canonical).toBe(`https://${HOST_DE_EMPRESA}/portal/${PORTAL}`);
    expect(m.title).toBeDefined();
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

  it("sin portal no se indexa nunca: los mismos metadatos que la carta que no está", async () => {
    estado.cartas = [carta(1), carta(2)];
    for (const host of [HOST_DE_EMPRESA, HOST_COMPARTIDO]) {
      comoPedido(host);
      const { generateMetadata } = await cargar();
      expect(await generateMetadata(), host).toEqual({ robots: { index: false, follow: false } });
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
