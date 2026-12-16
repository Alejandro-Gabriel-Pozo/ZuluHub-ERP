import type { Metadata } from "next";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AlcanceDelHost } from "../../src/capacidades/experiencia/puerta";

/// <reference path="../../apps/web/ui/css-modules.d.ts" />

/**
 * DEC-CAT-069: la dirección del portal según el host. En un host DEDICADO a una empresa (su instalación) el portal vive en `/` y el código no se muestra nunca: `/portal/<código>` pasa (308) a `/`, el enlace
 * «← PORTAL» de la carta apunta a `/` y la canónica es `/`. En un host compartido todo sigue como antes (`/portal/<código>`, que se sirve). Un código que no se sirve es la 404 neutra, nunca una redirección.
 */
vi.mock("server-only", () => ({}));
const pedidoActual = vi.hoisted(() => ({ encabezados: new Headers() }));
vi.mock("next/headers", () => ({ headers: () => Promise.resolve(pedidoActual.encabezados) }));

const MARCA = "00000e02-0000-4000-8000-0000000000aa";
const EMPRESA = "00000e02-0000-4000-8000-0000000000bb";
const HOST_DEDICADO = "carta.cliente.test";
const HOST_DE_MARCA_DE_UNA_EMPRESA = "carta.hotel.test";
const HOST_COMPARTIDO = "carta.plataforma.test";
const PORTAL = "codigo-del-portal-xxxxxxxxxxxxxxxx";
const CARTA = "codigo-de-la-carta-xxxxxxxxxxxxxxxx";

const estado = vi.hoisted(() => ({ servido: true }));

vi.mock("../../apps/web/servidor/fuente-de-puertas", async () => {
  const { ok: bien } = await import("../../src/primitivas/resultado/resultado");
  return {
    fuenteDePuertas: {
      consultarHost: (host: string, superficie: string) => {
        if (superficie !== "CARTA") return Promise.resolve(bien(null));
        if (host === HOST_DEDICADO) {
          return Promise.resolve(
            bien({ marcaId: MARCA, duenio: { tipo: "EMPRESA", empresaId: EMPRESA } }),
          );
        }
        if (host === HOST_DE_MARCA_DE_UNA_EMPRESA) {
          return Promise.resolve(
            bien({ marcaId: MARCA, duenio: { tipo: "MARCA", empresaUnica: EMPRESA } }),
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
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    portalPublico: () => ({
      porCodigo: (_alcance: AlcanceDelHost, codigo: string) =>
        Promise.resolve(
          estado.servido && codigo === PORTAL
            ? {
                codigo,
                cuentasDeImagen: [],
                variante: "A",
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
              }
            : null,
        ),
      codigoDelPortalDeLaCarta: (_alcance: AlcanceDelHost, carta: string) =>
        Promise.resolve(estado.servido && carta === CARTA ? PORTAL : null),
    }),
  },
}));

const comoPedido = (host: string): void => {
  pedidoActual.encabezados = new Headers({ host });
};

type Pagina = Readonly<{
  default: (p: { params: Promise<{ codigo: string }> }) => Promise<unknown>;
  generateMetadata: (p: { params: Promise<{ codigo: string }> }) => Promise<Metadata>;
}>;
const cargar = (): Promise<Pagina> =>
  import(/* @vite-ignore */ "../../apps/web/app/s/carta/portal/[codigo]/page");
const props = (codigo: string) => ({ params: Promise.resolve({ codigo }) });

async function resultado(
  codigo: string,
): Promise<
  | { tipo: "pagina"; pagina: ReactElement }
  | { tipo: "noEncontrada" }
  | { tipo: "redireccion"; digest: string }
> {
  const { default: Pagina } = await cargar();
  try {
    return { tipo: "pagina", pagina: (await Pagina(props(codigo))) as ReactElement };
  } catch (error) {
    const crudo = (error as { digest?: unknown }).digest;
    const digest = typeof crudo === "string" ? crudo : "";
    if (digest.includes("404")) return { tipo: "noEncontrada" };
    if (digest.startsWith("NEXT_REDIRECT")) return { tipo: "redireccion", digest };
    throw error;
  }
}

beforeEach(() => {
  estado.servido = true;
  vi.stubEnv("VERCEL_ENV", "production");
});

describe("/portal/<código> según el host (DEC-CAT-069)", () => {
  it("host dedicado (empresa o marca de una empresa): redirección PERMANENTE (308) a la raíz, sin el código", async () => {
    for (const host of [HOST_DEDICADO, HOST_DE_MARCA_DE_UNA_EMPRESA]) {
      comoPedido(host);
      const r = await resultado(PORTAL);
      expect(r.tipo, host).toBe("redireccion");
      if (r.tipo !== "redireccion") return;
      expect(r.digest, host).toContain("308");
      expect(r.digest, host).toContain(";/;");
      expect(r.digest, host).not.toContain(PORTAL);
    }
  });

  it("host compartido: sigue sirviéndose en /portal/<código>, sin redirección", async () => {
    comoPedido(HOST_COMPARTIDO);
    expect((await resultado(PORTAL)).tipo).toBe("pagina");
  });

  it("violación inyectada: un código que no se sirve (inexistente, de otra empresa o portal apagado) es la 404 neutra en TODO host: nunca redirige a la raíz", async () => {
    for (const host of [HOST_DEDICADO, HOST_DE_MARCA_DE_UNA_EMPRESA, HOST_COMPARTIDO]) {
      comoPedido(host);
      expect(await resultado("codigo-mal-escrito"), `${host} mal escrito`).toEqual({
        tipo: "noEncontrada",
      });
      estado.servido = false;
      expect(await resultado(PORTAL), `${host} apagado`).toEqual({ tipo: "noEncontrada" });
      estado.servido = true;
    }
  });

  it("la canónica: la raíz en un host dedicado; /portal/<código> en uno compartido", async () => {
    const { generateMetadata } = await cargar();
    comoPedido(HOST_DEDICADO);
    expect((await generateMetadata(props(PORTAL))).alternates?.canonical).toBe(
      `https://${HOST_DEDICADO}/`,
    );
    comoPedido(HOST_COMPARTIDO);
    expect((await generateMetadata(props(PORTAL))).alternates?.canonical).toBe(
      `https://${HOST_COMPARTIDO}/portal/${PORTAL}`,
    );
  });
});

describe("el enlace «← PORTAL» de la carta (DEC-CAT-069)", () => {
  const enlace = async (host: string, carta = CARTA) => {
    comoPedido(host);
    const { exigirPuerta } = await import("../../apps/web/servidor/pedido");
    const { enlaceAlPortalDeLaCarta } = await import("../../apps/web/servidor/portal-publico");
    return enlaceAlPortalDeLaCarta(await exigirPuerta("CARTA"), carta);
  };

  it("host dedicado: apunta a la raíz; host compartido: a /portal/<código>", async () => {
    expect((await enlace(HOST_DEDICADO))?.href).toBe("/");
    expect((await enlace(HOST_DE_MARCA_DE_UNA_EMPRESA))?.href).toBe("/");
    expect((await enlace(HOST_COMPARTIDO))?.href).toBe(`/portal/${PORTAL}`);
  });

  it("sin portal que se sirva no hay flecha en ningún host", async () => {
    estado.servido = false;
    for (const host of [HOST_DEDICADO, HOST_COMPARTIDO]) expect(await enlace(host)).toBeNull();
  });
});
