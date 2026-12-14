import type { ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HOSTERIA } from "../fixtures/vidrieras/hosteria";
import type { VidrieraPublicada } from "../../src/puertos/vidriera-publica";

/// <reference path="../../apps/web/ui/css-modules.d.ts" />

/**
 * La página de la carta emite los datos estructurados (DEC-CAT-050) SOLO si se indexa: dominio propio de una empresa y producción. Previene: un `Restaurant` con menú y precios en el host compartido
 * o en un despliegue de prueba (la misma regla que `robots`, nunca una propia). Se llama a la página real con una puerta y una lectura de cartas falsas y se mira el árbol que devuelve.
 */
vi.mock("server-only", () => ({}));
const pedidoActual = vi.hoisted(() => ({ encabezados: new Headers() }));
vi.mock("next/headers", () => ({ headers: () => Promise.resolve(pedidoActual.encabezados) }));

const MARCA = "00000e01-0000-4000-8000-0000000000aa";
const EMPRESA = "00000e01-0000-4000-8000-0000000000bb";
const HOST_DE_EMPRESA = "carta.cliente.test";
const HOST_COMPARTIDO = "carta.plataforma.test";
const NONCE = "bm9uY2UtZGUtcHJ1ZWJhLTE2Ynl0ZXM=";

vi.mock("../../apps/web/servidor/fuente-de-puertas", async () => {
  const { ok: bien } = await import("../../src/primitivas/resultado/resultado");
  return {
    fuenteDePuertas: {
      consultarHost: (host: string, superficie: string) => {
        if (superficie !== "CARTA") return Promise.resolve(bien(null));
        if (host === HOST_DE_EMPRESA) {
          return Promise.resolve(
            bien({ marcaId: MARCA, duenio: { tipo: "EMPRESA", empresaId: EMPRESA } }),
          );
        }
        if (host === HOST_COMPARTIDO) {
          return Promise.resolve(bien({ marcaId: MARCA, duenio: { tipo: "MARCA" } }));
        }
        return Promise.resolve(bien(null));
      },
      leerMarca: () => Promise.resolve({ nombre: "Hoteles del Sur", tema: {}, hostDeApp: null }),
    },
  };
});

const nombreActual = vi.hoisted(() => ({ valor: null as string | null }));

const PUBLICADA_BASE: VidrieraPublicada = {
  id: HOSTERIA.id,
  codigo: HOSTERIA.codigo,
  nombre: HOSTERIA.nombre,
  rubro: HOSTERIA.rubro,
  lugar: null,
  mensajeDePortada: null,
  nombreDeDireccion: null,
  perillasDeModelo: [],
  identidad: {
    modelo: "LISTA",
    cara: null,
    colorPropio: null,
    colorDeLaEmpresa: null,
    logo: null,
    portada: null,
  },
  redes: { instagram: null, whatsapp: null, ubicacion: null, facebook: null },
  cuentasDeImagen: [],
  letraBase: "NORMAL",
  secciones: HOSTERIA.secciones,
};

vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    vidrieraPublica: () => ({
      porCodigo: () =>
        Promise.resolve({ ...PUBLICADA_BASE, nombreDeDireccion: nombreActual.valor }),
      codigoDeLaDireccion: () => Promise.resolve(HOSTERIA.codigo),
    }),
    portalPublico: () => ({ codigoDelPortalDeLaCarta: () => Promise.resolve(null) }),
  },
}));

// Las rutas van en variables: así el compilador de la raíz (sin DOM) no arrastra la UI de la web, igual que `carta-raiz.test.ts`.
const PAGINA = "../../apps/web/app/s/carta/[codigo]/page";
const COMPONENTE = "../../apps/web/ui/componentes/DatosEstructurados";

type Props = Readonly<{ params: Promise<{ codigo: string }> }>;
type Modulo = Readonly<{ default: (p: Props) => Promise<ReactElement> }>;

/** Los hijos directos del fragmento que devuelve la página. */
async function hijosDeLaPagina(host: string): Promise<ReactNode[]> {
  pedidoActual.encabezados = new Headers({ host, "x-pd-nonce": NONCE });
  const { default: Pagina } = (await import(/* @vite-ignore */ PAGINA)) as Modulo;
  const pagina = await Pagina({ params: Promise.resolve({ codigo: HOSTERIA.codigo }) });
  const { children } = pagina.props as { children: ReactNode[] };
  return children;
}

/** El JSON de los datos estructurados que lleva la página, o `null` si no lleva. */
async function datosEstructurados(host: string): Promise<string | null> {
  const { DatosEstructurados } = (await import(/* @vite-ignore */ COMPONENTE)) as Readonly<{
    DatosEstructurados: unknown;
  }>;
  const elemento = (await hijosDeLaPagina(host)).find(
    (h): h is ReactElement<{ json: string; nonce: string | null }> =>
      typeof h === "object" && h !== null && "type" in h && h.type === DatosEstructurados,
  );
  if (elemento === undefined) return null;
  expect(elemento.props.nonce).toBe(NONCE);
  return elemento.props.json;
}

beforeEach(() => {
  vi.stubEnv("VERCEL_ENV", "production");
  nombreActual.valor = null;
});

type ModuloConMetadatos = Readonly<{
  generateMetadata: (
    p: Props,
  ) => Promise<{ alternates?: { canonical?: string }; openGraph?: { url?: string } }>;
}>;

async function canonicaDeLaPagina(
  tramo: string,
): Promise<[string | undefined, string | undefined]> {
  pedidoActual.encabezados = new Headers({ host: HOST_DE_EMPRESA, "x-pd-nonce": NONCE });
  const { generateMetadata } = (await import(/* @vite-ignore */ PAGINA)) as ModuloConMetadatos;
  const m = await generateMetadata({ params: Promise.resolve({ codigo: tramo }) });
  return [m.alternates?.canonical, m.openGraph?.url];
}

describe("la canónica de la carta (DEC-CAT-052)", () => {
  it("con nombre de dirección, la canónica y og:url son /<nombre>, aunque se entre por el código", async () => {
    nombreActual.valor = "los-miches";
    const esperada = `https://${HOST_DE_EMPRESA}/los-miches`;
    expect(await canonicaDeLaPagina(HOSTERIA.codigo)).toEqual([esperada, esperada]);
  });

  it("sin nombre, la canónica sigue siendo el código", async () => {
    const esperada = `https://${HOST_DE_EMPRESA}/${HOSTERIA.codigo}`;
    expect(await canonicaDeLaPagina(HOSTERIA.codigo)).toEqual([esperada, esperada]);
  });
});

describe("los datos estructurados de la carta", () => {
  it("en el dominio propio de la empresa y en producción, la página lleva el Restaurant con su menú", async () => {
    const json = await datosEstructurados(HOST_DE_EMPRESA);
    expect(json).not.toBeNull();
    const datos = JSON.parse(json ?? "{}") as { "@type": string; name: string };
    expect(datos["@type"]).toBe("Restaurant");
    expect(datos.name).toBe(HOSTERIA.nombre);
  });

  it("violación inyectada: en el host compartido de la marca no se emiten", async () => {
    expect(await datosEstructurados(HOST_COMPARTIDO)).toBeNull();
  });

  it("violación inyectada: fuera de producción, ni en el dominio propio", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(await datosEstructurados(HOST_DE_EMPRESA)).toBeNull();
  });
});
