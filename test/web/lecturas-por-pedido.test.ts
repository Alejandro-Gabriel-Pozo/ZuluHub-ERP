import type * as ReactReal from "react";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AlcanceDelHost } from "../../src/capacidades/experiencia/puerta";
import { deLaEmpresa, deLaMarca } from "../utilidades/alcance-del-host";
import { HOST_VIDRIERA_A, MARCA_A, MARCA_B } from "../utilidades/puertas-falsas";

/// <reference path="../../apps/web/ui/css-modules.d.ts" />

/**
 * T1a: cada lectura pública de la carta y del portal se hace UNA sola vez por pedido (antes la hacían `generateMetadata` y la página, cada una por su cuenta). La memoria es la de `cache` de React,
 * que vive solo dentro del pedido que se arma; acá se simula con un reemplazo que recuerda dentro de «un pedido» y se vacía al empezar otro (`nuevoPedido`), y que, fuera de uno, no recuerda nada
 * (como React fuera del render). Se prueba: que cada lectura se cuenta una vez (y dos sin la memoria), que dos hosts nunca comparten una entrada, que un pedido nuevo vuelve a leer y que el nonce
 * de la CSP sigue siendo el de cada pedido.
 */
vi.mock("server-only", () => ({}));
const pedidoActual = vi.hoisted(() => ({ encabezados: new Headers() }));
vi.mock("next/headers", () => ({ headers: () => Promise.resolve(pedidoActual.encabezados) }));

const memoria = vi.hoisted(() => ({
  /** `null`: no hay pedido en curso (como una acción o una ruta): `cache` no recuerda nada. */
  actual: null as Map<unknown, Map<string, unknown>> | null,
}));
vi.mock("react", async (original) => {
  const real = await original<typeof ReactReal>();
  return {
    ...real,
    cache:
      <A extends unknown[], R>(funcion: (...argumentos: A) => R) =>
      (...argumentos: A): R => {
        const guardado = memoria.actual;
        if (guardado === null) return funcion(...argumentos);
        const delaFuncion = guardado.get(funcion) ?? new Map<string, unknown>();
        guardado.set(funcion, delaFuncion);
        const clave = JSON.stringify(argumentos);
        if (!delaFuncion.has(clave)) delaFuncion.set(clave, funcion(...argumentos));
        return delaFuncion.get(clave) as R;
      },
  };
});
const nuevoPedido = (): void => {
  memoria.actual = new Map();
};
const fueraDeUnPedido = (): void => {
  memoria.actual = null;
};

const MARCA = "00000e03-0000-4000-8000-0000000000aa";
const EMPRESA = "00000e03-0000-4000-8000-0000000000bb";
const HOST_DEDICADO = "carta.cliente.test";
const PORTAL = "codigo-del-portal-xxxxxxxxxxxxxxxx";
const NONCE_UNO = "AAAAAAAAAAAAAAAAAAAAAA";
const NONCE_DOS = "BBBBBBBBBBBBBBBBBBBBBB";

const lecturas = vi.hoisted(() => ({
  raiz: 0,
  portalPorCodigo: 0,
  vidrieraPorCodigo: 0,
  direccion: 0,
  portalDeLaCarta: 0,
}));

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

vi.mock("../../apps/web/servidor/fuente-de-puertas", async () => {
  const { ok: bien } = await import("../../src/primitivas/resultado/resultado");
  const { crearPuertaFalsa } = await import("../utilidades/puertas-falsas");
  const falsa = crearPuertaFalsa();
  return {
    fuenteDePuertas: {
      consultarHost: (host: string, superficie: string) =>
        host === HOST_DEDICADO && superficie === "CARTA"
          ? Promise.resolve(
              bien({ marcaId: MARCA, duenio: { tipo: "EMPRESA", empresaId: EMPRESA } }),
            )
          : falsa.consultarHost(host, superficie as "APP" | "LANDING" | "CARTA"),
      leerMarca: (marcaId: string) =>
        marcaId === MARCA
          ? Promise.resolve({ nombre: "Cliente", tema: {}, hostDeApp: null })
          : falsa.leerMarca(marcaId),
    },
  };
});
vi.mock("../../apps/web/servidor/composicion", async () => {
  const { crearVidrieraPublicaFalsa } = await import("../utilidades/vidriera-publica-falsa");
  const { MARCA_A: A, MARCA_B: B } = await import("../utilidades/puertas-falsas");
  const falsa = crearVidrieraPublicaFalsa({ "ejemplo-cafeteria": A.id, "ejemplo-panaderia": B.id });
  return {
    web: {
      portalPublico: () => ({
        codigoDeLaRaiz: () => {
          lecturas.raiz += 1;
          return Promise.resolve(PORTAL);
        },
        porCodigo: (_alcance: AlcanceDelHost, codigo: string) => {
          lecturas.portalPorCodigo += 1;
          return Promise.resolve(codigo === PORTAL ? portalPublicado(codigo) : null);
        },
        codigoDelPortalDeLaCarta: () => {
          lecturas.portalDeLaCarta += 1;
          return Promise.resolve(null);
        },
      }),
      vidrieraPublica: () => ({
        ...falsa,
        porCodigo: (host: AlcanceDelHost, codigo: string) => {
          lecturas.vidrieraPorCodigo += 1;
          return falsa.porCodigo(host, codigo);
        },
        codigoDeLaDireccion: (host: AlcanceDelHost, nombre: string) => {
          lecturas.direccion += 1;
          return falsa.codigoDeLaDireccion(host, nombre);
        },
      }),
    },
  };
});

const comoPedido = (host: string, nonce?: string): void => {
  pedidoActual.encabezados = new Headers({
    host,
    ...(nonce === undefined ? {} : { "x-pd-nonce": nonce }),
  });
};

type PaginaRaiz = Readonly<{
  default: () => Promise<unknown>;
  generateMetadata: () => Promise<object>;
}>;
type PaginaDeCarta = Readonly<{
  default: (p: { params: Promise<{ codigo: string }> }) => Promise<unknown>;
  generateMetadata: (p: { params: Promise<{ codigo: string }> }) => Promise<object>;
}>;
const RAIZ = "../../apps/web/app/s/carta/";
const cargarRaiz = (): Promise<PaginaRaiz> =>
  import(/* @vite-ignore */ `${RAIZ}page`) as Promise<PaginaRaiz>;
const cargarCarta = (): Promise<PaginaDeCarta> =>
  import(/* @vite-ignore */ `${RAIZ}[codigo]/page`) as Promise<PaginaDeCarta>;

/** Lo que hace Next con la raíz del portal: los metadatos y la página, en el mismo pedido. */
async function pedirLaRaizDelPortal(): Promise<ReactElement> {
  const { default: Pagina, generateMetadata } = await cargarRaiz();
  await generateMetadata();
  return (await Pagina()) as ReactElement;
}

/** Lo que hace Next con una carta: los metadatos y la página, en el mismo pedido. */
async function pedirLaCarta(codigo: string): Promise<void> {
  const { default: Pagina, generateMetadata } = await cargarCarta();
  const params = Promise.resolve({ codigo });
  await generateMetadata({ params });
  await Pagina({ params });
}

beforeEach(() => {
  vi.stubEnv("VERCEL_ENV", "preview");
  for (const clave of Object.keys(lecturas) as (keyof typeof lecturas)[]) lecturas[clave] = 0;
  nuevoPedido();
});

describe("la raíz del portal lee una vez por pedido", () => {
  it("con la memoria del pedido: una lectura de la raíz y una del portal (antes eran dos de cada una)", async () => {
    comoPedido(HOST_DEDICADO);
    await pedirLaRaizDelPortal();
    expect(lecturas.raiz).toBe(1);
    expect(lecturas.portalPorCodigo).toBe(1);
  });

  it("sin la memoria (fuera de un pedido, como antes del cambio) se repiten: la prueba de arriba mide algo", async () => {
    fueraDeUnPedido();
    comoPedido(HOST_DEDICADO);
    await pedirLaRaizDelPortal();
    expect(lecturas.raiz).toBe(2);
    expect(lecturas.portalPorCodigo).toBe(2);
  });

  it("un pedido NUEVO vuelve a leer: nada se guarda de un pedido al siguiente", async () => {
    comoPedido(HOST_DEDICADO);
    await pedirLaRaizDelPortal();
    nuevoPedido();
    await pedirLaRaizDelPortal();
    expect(lecturas.raiz).toBe(2);
    expect(lecturas.portalPorCodigo).toBe(2);
  });

  it("el nonce de la CSP sigue siendo el de cada pedido, aunque la lectura se comparta", async () => {
    comoPedido(HOST_DEDICADO, NONCE_UNO);
    const uno = await pedirLaRaizDelPortal();
    nuevoPedido();
    comoPedido(HOST_DEDICADO, NONCE_DOS);
    const dos = await pedirLaRaizDelPortal();
    const nonceDe = (pagina: ReactElement): unknown =>
      (pagina.props as { children: ReactElement[] }).children[0]?.props &&
      ((pagina.props as { children: ReactElement[] }).children[0]?.props as { nonce: unknown })
        .nonce;
    expect(nonceDe(uno)).toBe(NONCE_UNO);
    expect(nonceDe(dos)).toBe(NONCE_DOS);
  });
});

describe("la carta lee una vez por pedido", () => {
  it("con la memoria del pedido: una lectura de la carta y una de su dirección, entre los metadatos y la página", async () => {
    comoPedido(HOST_VIDRIERA_A);
    await pedirLaCarta("ejemplo-cafeteria");
    expect(lecturas.vidrieraPorCodigo).toBe(1);
    expect(lecturas.direccion).toBe(1);
    expect(lecturas.portalDeLaCarta).toBe(1);
  });

  it("sin la memoria se repiten (como antes del cambio)", async () => {
    fueraDeUnPedido();
    comoPedido(HOST_VIDRIERA_A);
    await pedirLaCarta("ejemplo-cafeteria");
    expect(lecturas.vidrieraPorCodigo).toBe(2);
    expect(lecturas.direccion).toBe(2);
  });
});

describe("aislamiento entre hosts dentro de un mismo pedido", () => {
  it("la misma carta pedida con el alcance de otra marca NO reutiliza la lectura de la primera", async () => {
    const { vidrieraParaLaPantalla } = await import("../../apps/web/servidor/vidriera");
    const deA = await vidrieraParaLaPantalla(deLaMarca(MARCA_A.id), "ejemplo-cafeteria");
    const deB = await vidrieraParaLaPantalla(deLaMarca(MARCA_B.id), "ejemplo-cafeteria");
    expect(deA?.vista.nombre).toBe("La Esquina Café");
    expect(deB).toBeNull();
    expect(lecturas.vidrieraPorCodigo).toBe(2);
    // y repetir cada una sí se recuerda
    await vidrieraParaLaPantalla(deLaMarca(MARCA_A.id), "ejemplo-cafeteria");
    await vidrieraParaLaPantalla(deLaMarca(MARCA_B.id), "ejemplo-cafeteria");
    expect(lecturas.vidrieraPorCodigo).toBe(2);
  });

  it("la clave distingue la marca, el dueño (compartido o dedicado, y cuál empresa), la lectura y cada argumento", async () => {
    const { claveDeLectura } = await import("../../apps/web/servidor/lectura-por-pedido");
    const base = claveDeLectura(deLaMarca(MARCA_A.id), "x", ["c"]);
    expect(claveDeLectura(deLaMarca(MARCA_A.id), "x", ["c"])).toBe(base);
    const otras = [
      claveDeLectura(deLaMarca(MARCA_B.id), "x", ["c"]),
      claveDeLectura(deLaEmpresa(MARCA_A.id, EMPRESA), "x", ["c"]),
      claveDeLectura(deLaEmpresa(MARCA_A.id, MARCA), "x", ["c"]),
      claveDeLectura(deLaMarca(MARCA_A.id), "y", ["c"]),
      claveDeLectura(deLaMarca(MARCA_A.id), "x", ["d"]),
      claveDeLectura(deLaMarca(MARCA_A.id), "x", ["c", true]),
      claveDeLectura(deLaMarca(MARCA_A.id), "x", []),
    ];
    expect(new Set([base, ...otras]).size).toBe(otras.length + 1);
  });

  it("un host dedicado a una empresa y el compartido de la misma marca no comparten entrada", async () => {
    const { unaVezPorPedido } = await import("../../apps/web/servidor/lectura-por-pedido");
    let leidas = 0;
    const leer = (): Promise<number> => Promise.resolve((leidas += 1));
    const compartido = await unaVezPorPedido(deLaMarca(MARCA), "x", ["c"], leer);
    const dedicado = await unaVezPorPedido(deLaEmpresa(MARCA, EMPRESA), "x", ["c"], leer);
    expect([compartido, dedicado, leidas]).toEqual([1, 2, 2]);
  });
});

describe("el comportamiento de la memoria", () => {
  it("dos pedidos a la vez de la misma lectura dentro de un pedido comparten UNA sola lectura", async () => {
    const { unaVezPorPedido } = await import("../../apps/web/servidor/lectura-por-pedido");
    let leidas = 0;
    const leer = async (): Promise<number> => {
      leidas += 1;
      await new Promise((r) => setTimeout(r, 5));
      return leidas;
    };
    const alcance = deLaMarca(MARCA);
    const resultados = await Promise.all([
      unaVezPorPedido(alcance, "x", [], leer),
      unaVezPorPedido(alcance, "x", [], leer),
      unaVezPorPedido(alcance, "x", [], leer),
    ]);
    expect(resultados).toEqual([1, 1, 1]);
    expect(leidas).toBe(1);
  });

  it("una lectura que falla repite el mismo fallo en el resto del pedido, sin volver a la base; en el pedido siguiente se intenta de nuevo", async () => {
    const { unaVezPorPedido } = await import("../../apps/web/servidor/lectura-por-pedido");
    let intentos = 0;
    const leer = (): Promise<string> => {
      intentos += 1;
      return intentos === 1 ? Promise.reject(new Error("base caída")) : Promise.resolve("ok");
    };
    const alcance = deLaMarca(MARCA);
    await expect(unaVezPorPedido(alcance, "x", [], leer)).rejects.toThrow("base caída");
    await expect(unaVezPorPedido(alcance, "x", [], leer)).rejects.toThrow("base caída");
    expect(intentos).toBe(1);
    nuevoPedido();
    await expect(unaVezPorPedido(alcance, "x", [], leer)).resolves.toBe("ok");
    expect(intentos).toBe(2);
  });

  it("un resultado nulo también se recuerda (la misma respuesta para lo que no se sirve, sin volver a preguntar)", async () => {
    const { unaVezPorPedido } = await import("../../apps/web/servidor/lectura-por-pedido");
    let leidas = 0;
    const leer = (): Promise<null> => {
      leidas += 1;
      return Promise.resolve(null);
    };
    await unaVezPorPedido(deLaMarca(MARCA), "x", ["z"], leer);
    await unaVezPorPedido(deLaMarca(MARCA), "x", ["z"], leer);
    expect(leidas).toBe(1);
  });
});
