import type * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AlcanceDelHost } from "../../src/capacidades/experiencia/puerta";
import type { PortalPublicado } from "../../src/puertos/portal-publico";

/// <reference path="../../apps/web/ui/css-modules.d.ts" />

/**
 * Las páginas públicas (portal, carta y la raíz que muestra el portal) leen la base UNA vez por pedido: `generateMetadata` y la página piden lo mismo y antes lo pedían dos veces
 * (medido el 14/12/2026 en el portal de HDN). La memoria es la de `cache` de React, que en Next vive solo dentro de UN pedido; acá se la reemplaza por una equivalente que se vacía en cada «pedido»
 * (`nuevoPedido`). Se prueba además que la memoria nunca cruza hosts: un pedido tiene un solo host, la memoria muere con el pedido y la clave es la puerta resuelta para ese host.
 */
vi.mock("server-only", () => ({}));

const memoria = vi.hoisted(() => ({ pedido: new Map<unknown, Map<string, unknown>>() }));
vi.mock("react", async (original) => {
  const real = await original<typeof React>();
  // Como `cache` de React en un pedido de Next: misma función y mismos argumentos (por identidad) devuelven lo mismo, hasta que empieza otro pedido.
  const cache = <A extends unknown[], R>(fn: (...args: A) => R) => {
    const ids = new WeakMap<object, number>();
    let siguiente = 0;
    const id = (v: unknown): string => {
      if (typeof v !== "object" || v === null) return JSON.stringify(v) ?? "undefined";
      if (!ids.has(v)) ids.set(v, ++siguiente);
      return `#${String(ids.get(v))}`;
    };
    return (...args: A): R => {
      const deLaFuncion = memoria.pedido.get(fn) ?? new Map<string, unknown>();
      memoria.pedido.set(fn, deLaFuncion);
      const clave = args.map(id).join("|");
      if (!deLaFuncion.has(clave)) deLaFuncion.set(clave, fn(...args));
      return deLaFuncion.get(clave) as R;
    };
  };
  return { ...real, cache };
});

const pedidoActual = vi.hoisted(() => ({ encabezados: new Headers() }));
vi.mock("next/headers", () => ({ headers: () => Promise.resolve(pedidoActual.encabezados) }));

const MARCA = "00000e01-0000-4000-8000-0000000000aa";
const EMPRESA_A = "00000e01-0000-4000-8000-0000000000bb";
const EMPRESA_B = "00000e01-0000-4000-8000-0000000000cc";
const HOST_A = "carta.empresa-a.test";
const HOST_B = "carta.empresa-b.test";
const CODIGO = "codigo-del-portal-xxxxxxxxxxxxxxxx";
const CARTA = "codigo-de-la-carta-xxxxxxxxxxxxxxxx";

const lecturas = vi.hoisted(() => ({
  portal: [] as [AlcanceDelHost, string][],
  raiz: [] as AlcanceDelHost[],
  carta: [] as [AlcanceDelHost, string][],
  direccion: [] as [AlcanceDelHost, string][],
  enlace: [] as [AlcanceDelHost, string][],
}));

vi.mock("../../apps/web/servidor/fuente-de-puertas", async () => {
  const { ok: bien } = await import("../../src/primitivas/resultado/resultado");
  const de = (empresaId: string) =>
    Promise.resolve(bien({ marcaId: MARCA, duenio: { tipo: "EMPRESA", empresaId } }));
  return {
    fuenteDePuertas: {
      consultarHost: (host: string, superficie: string) => {
        if (superficie !== "CARTA") return Promise.resolve(bien(null));
        if (host === HOST_A) return de(EMPRESA_A);
        if (host === HOST_B) return de(EMPRESA_B);
        return Promise.resolve(bien(null));
      },
      leerMarca: () => Promise.resolve({ nombre: "Marca", tema: {}, hostDeApp: null }),
    },
  };
});

const publicado = (titulo: string): PortalPublicado => ({
  codigo: CODIGO,
  cuentasDeImagen: [],
  variante: "A",
  lineaSuperior: null,
  titulo,
  colorEncabezado: null,
  colorPagina: null,
  colorDetras: null,
  logoVisible: false,
  imagen: null,
  logo: null,
  tarjetas: [],
  zonas: [],
});

vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    portalPublico: () => ({
      porCodigo: (alcance: AlcanceDelHost, codigo: string) => {
        lecturas.portal.push([alcance, codigo]);
        const empresa = alcance.duenio.tipo === "EMPRESA" ? alcance.duenio.empresaId : "";
        return Promise.resolve(publicado(empresa === EMPRESA_A ? "Portal de A" : "Portal de B"));
      },
      codigoDeLaRaiz: (alcance: AlcanceDelHost) => {
        lecturas.raiz.push(alcance);
        return Promise.resolve(CODIGO);
      },
      codigoDelPortalDeLaCarta: (alcance: AlcanceDelHost, codigo: string) => {
        lecturas.enlace.push([alcance, codigo]);
        return Promise.resolve(null);
      },
    }),
    vidrieraPublica: () => ({
      codigoDeLaDireccion: (alcance: AlcanceDelHost, tramo: string) => {
        lecturas.direccion.push([alcance, tramo]);
        return Promise.resolve(CARTA);
      },
      porCodigo: (alcance: AlcanceDelHost, codigo: string) => {
        lecturas.carta.push([alcance, codigo]);
        // La carta en sí no hace falta: con `null` la página corta en la 404 después de leer (lo que se cuenta acá son las lecturas).
        return Promise.resolve(null);
      },
    }),
  },
}));

type Pagina = Readonly<{
  default: (props?: unknown) => Promise<unknown>;
  generateMetadata: (props?: unknown) => Promise<unknown>;
}>;
const cargar = (ruta: string): Promise<Pagina> =>
  import(/* @vite-ignore */ `../../apps/web/app/s/carta/${ruta}`) as Promise<Pagina>;

/** Un pedido nuevo al host: la memoria por pedido empieza vacía. */
const nuevoPedido = (host: string): void => {
  memoria.pedido = new Map();
  pedidoActual.encabezados = new Headers({ host });
};

/** La página entera de un pedido, como la arma Next: primero los metadatos, después la página (que puede cortar con 404). */
async function pedir(ruta: string, props?: unknown): Promise<void> {
  const modulo = await cargar(ruta);
  await modulo.generateMetadata(props);
  try {
    await modulo.default(props);
  } catch (error) {
    const digest = (error as { digest?: unknown }).digest;
    if (typeof digest !== "string" || !digest.includes("404")) throw error;
  }
}

beforeEach(() => {
  for (const lista of Object.values(lecturas)) lista.length = 0;
  vi.stubEnv("VERCEL_ENV", "preview");
});

describe("una lectura de la base por pedido en las páginas públicas", () => {
  it("el portal: metadatos y página leen el portal UNA vez", async () => {
    nuevoPedido(HOST_A);
    await pedir("portal/[codigo]/page", { params: Promise.resolve({ codigo: CODIGO }) });
    expect(lecturas.portal).toHaveLength(1);
  });

  it("la raíz que muestra el portal: el código de la raíz y el portal, UNA vez cada uno", async () => {
    nuevoPedido(HOST_A);
    await pedir("page");
    expect(lecturas.raiz).toHaveLength(1);
    expect(lecturas.portal).toHaveLength(1);
  });

  it("la carta por su nombre de dirección: la dirección y la carta UNA vez cada una, y el enlace al portal a la par", async () => {
    nuevoPedido(HOST_A);
    await pedir("[codigo]/page", { params: Promise.resolve({ codigo: "los-miches" }) });
    expect(lecturas.direccion).toHaveLength(1);
    expect(lecturas.carta).toHaveLength(1);
    expect(lecturas.enlace).toHaveLength(1);
  });

  it("cada pedido lee de nuevo: la memoria no sobrevive al pedido (un cambio guardado se ve en la visita siguiente)", async () => {
    for (let i = 0; i < 3; i++) {
      nuevoPedido(HOST_A);
      await pedir("portal/[codigo]/page", { params: Promise.resolve({ codigo: CODIGO }) });
    }
    expect(lecturas.portal).toHaveLength(3);
  });

  it("la memoria nunca cruza hosts: el mismo código pedido en otro host es otra lectura, con la puerta de ESE host", async () => {
    const props = () => ({ params: Promise.resolve({ codigo: CODIGO }) });
    const { default: Pagina } = await cargar("portal/[codigo]/page");
    /** El título que se VE (el h1 del portal): sale de la lectura de ESE pedido. */
    const tituloVisible = async (): Promise<string> => {
      const pagina = (await Pagina(props())) as {
        props: { children: readonly { props: { vista?: { titulo: string } } }[] };
      };
      const pantalla = pagina.props.children.find((h) => h.props.vista !== undefined);
      return pantalla?.props.vista?.titulo ?? "";
    };
    nuevoPedido(HOST_A);
    const deA = await tituloVisible();
    nuevoPedido(HOST_B);
    const deB = await tituloVisible();
    expect(lecturas.portal.map(([alcance]) => alcance.duenio)).toEqual([
      { tipo: "EMPRESA", empresaId: EMPRESA_A },
      { tipo: "EMPRESA", empresaId: EMPRESA_B },
    ]);
    expect(deA).toBe("Portal de A");
    expect(deB).toBe("Portal de B");
  });
});
