import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as SucursalElegida from "../../apps/web/servidor/sucursal-elegida";
import { errorDeCodigo, type Respuesta } from "../../src/capacidades/experiencia/respuesta";

/// <reference path="../../apps/web/ui/css-modules.d.ts" />

/**
 * La página de «Portal»: pide al servidor lo suyo, liga a la acción lo que la persona vio (la clave de creación de un portal nuevo —una nueva por apertura— o el portal y su versión) y pinta cada situación con
 * sus textos del catálogo: el formulario activo o apagado según el permiso, y los errores. Un solo `h1`.
 */
vi.mock("server-only", () => ({}));
// La sucursal de la barra (dueño, 02/12/2026) sale de otra consulta: acá no hay sucursales que mostrar.
vi.mock("../../apps/web/servidor/sucursal-elegida", async (importOriginal) => ({
  ...(await importOriginal<typeof SucursalElegida>()),
  sucursalDelPedido: () =>
    Promise.resolve({ ok: true, dato: { elegibles: [], elegida: null, efectiva: "" } }),
}));
const mundo = vi.hoisted(
  (): {
    permisos: unknown;
    respuesta: unknown;
    llamadas: unknown[][];
    claves: string[];
    ligadas: unknown[][];
  } => ({ permisos: null, respuesta: null, llamadas: [], claves: [], ligadas: [] }),
);
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  redirect: (destino: string) => {
    throw new Error(`REDIRECT ${destino}`);
  },
}));
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: { consultasDeEmpresas: () => ({ permisosDelActor: () => Promise.resolve(mundo.permisos) }) },
}));
vi.mock("../../apps/web/servidor/portal", () => ({
  cargarElPortal: (...args: unknown[]) => {
    mundo.llamadas.push(args);
    return Promise.resolve(mundo.respuesta);
  },
  nuevaClaveDePortal: () => {
    const clave = `clave-${String(mundo.claves.length + 1)}`;
    mundo.claves.push(clave);
    return clave;
  },
}));
vi.mock("../../apps/web/app/s/app/acciones-de-portal", () => ({
  guardarElAspectoDelPortalAccion: {
    bind: (...ligadas: unknown[]) => {
      mundo.ligadas.push(ligadas);
      return () => Promise.resolve({ error: null });
    },
  },
}));
vi.mock("../../apps/web/servidor/sesion", () => ({
  dependenciasDeSesion: {},
  empresaDelPedido: () =>
    Promise.resolve({
      puerta: { marca: { nombre: "Marca de prueba", hostDeApp: "app.ejemplo.test" } },
      entrada: {
        ok: true,
        dato: {
          tipo: "ENTRA",
          empresa: { nombre: "Empresa de prueba" },
          contexto: { id: "contexto" },
        },
      },
    }),
}));

const PAGINA = "../../apps/web/app/s/app/(operacion)/catalogo/portal/page";
const html = async () => {
  const { default: Pagina } = (await import(/* @vite-ignore */ PAGINA)) as {
    default: () => Promise<unknown>;
  };
  return renderToStaticMarkup((await Pagina()) as ReactNode);
};
const h1 = (m: string) => [...m.matchAll(/<h1\b[^>]*>(.*?)<\/h1>/g)].map((x) => x[1]);
const EXISTENTE = {
  id: "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b",
  version: 3,
  variante: "B",
  lineaSuperior: "Nuestros locales",
  titulo: "Elegí dónde ir",
  colorEncabezado: "#1f4e79",
  colorPagina: null,
  colorDetras: null,
  logoVisible: true,
  imagen: "https://res.cloudinary.com/demo/image/upload/v1700000000/portal/fondo.jpg",
  logo: null,
  direccion: "https://marca.test/portal/CODIGO",
  qrSvg: "<svg></svg>",
  sucursales: [],
  tarjetas: [],
  zonas: [],
};
const puede = (acciones: string[]) => {
  mundo.permisos = {
    ok: true,
    valor: { acciones, modulos: { activos: ["vidriera"], enSoloLectura: [] } },
  };
};

beforeEach(() => {
  Object.assign(mundo, { llamadas: [], claves: [], ligadas: [] });
  puede(["vidrieras.ver", "vidrieras.administrar_portal"]);
  mundo.respuesta = { ok: true, dato: null } satisfies Respuesta<unknown>;
});

describe("la página del Portal", () => {
  it("sin portal: un solo h1 «Portal», el formulario de la A y una clave de creación nueva ligada con versión null", async () => {
    const m = await html();
    expect(h1(m)).toEqual(["Portal"]);
    expect(m).toContain("A · Listado de tarjetas");
    expect(m).toContain("Nombre de la empresa");
    expect(mundo.claves).toEqual(["clave-1"]);
    expect(mundo.ligadas).toEqual([[null, { portalId: "clave-1", versionEsperada: null }]]);
    expect(m).not.toContain("Dirección de la imagen");
  });

  it("recargar es otro gesto: cada apertura fija su propia clave de creación", async () => {
    await html();
    await html();
    expect(mundo.claves).toEqual(["clave-1", "clave-2"]);
  });

  it("con portal: liga el portal y la versión que vio, muestra lo guardado y la imagen de la B", async () => {
    mundo.respuesta = { ok: true, dato: EXISTENTE };
    const m = await html();
    expect(mundo.claves).toEqual([]);
    expect(mundo.ligadas).toEqual([[null, { portalId: EXISTENTE.id, versionEsperada: 3 }]]);
    expect(m).toContain("Elegí dónde ir");
    expect(m).toContain("Dirección de la imagen");
    expect(m).toContain("fondo.jpg");
  });

  it("sin permiso de guardar: todo apagado y «Guardar» deshabilitado", async () => {
    puede(["vidrieras.ver"]);
    mundo.respuesta = { ok: true, dato: EXISTENTE };
    const m = await html();
    expect(m).toMatch(/<button[^>]*disabled[^>]*>\s*Guardar/);
    expect(m).not.toMatch(/<input[^>]*type="radio"(?![^>]*disabled)/);
  });

  it("un error de la consulta sale con su texto y sin formulario", async () => {
    mundo.respuesta = {
      ok: false,
      error: errorDeCodigo("SIN_PERMISO"),
    } satisfies Respuesta<unknown>;
    const m = await html();
    expect(h1(m)).toEqual(["Portal"]);
    expect(m).not.toContain("Nombre de la empresa");
  });
});
