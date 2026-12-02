import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as SucursalElegida from "../../apps/web/servidor/sucursal-elegida";
import { errorDeCodigo, type Respuesta } from "../../src/capacidades/experiencia/respuesta";

/// <reference path="../../apps/web/ui/css-modules.d.ts" />

/**
 * Las páginas «Nueva familia» y «Renombrar» una familia de productos, y el enlace «Nueva familia» de la lista: cada una pide al servidor lo suyo con el contexto de la empresa, liga a la acción lo que la
 * persona vio (la clave de creación, o la familia y su versión) y pinta cada situación con su texto del catálogo: «Guardar» activo o apagado según el permiso y el error genérico para una familia que
 * no está ahí. Un solo `h1` por página.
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
    llamadas: { que: string; args: unknown[] }[];
    respuesta: Record<string, unknown>;
    claves: string[];
    ligadas: { accion: string; args: unknown[] }[];
  } => ({ permisos: null, llamadas: [], respuesta: {}, claves: [], ligadas: [] }),
);
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    consultasDeEmpresas: () => ({
      permisosDelActor: () => Promise.resolve(mundo.permisos),
    }),
  },
}));
const lectura =
  (que: string) =>
  (...args: unknown[]) => {
    mundo.llamadas.push({ que, args });
    return Promise.resolve(mundo.respuesta[que]);
  };
vi.mock("../../apps/web/servidor/familias", () => ({ cargarLasFamilias: lectura("lista") }));
vi.mock("../../apps/web/servidor/familia", () => ({ cargarLaFamilia: lectura("una") }));
vi.mock("../../apps/web/servidor/nombre-de-familia", () => ({
  nuevaClaveDeFamilia: () => {
    const clave = `clave-${String(mundo.claves.length + 1)}`;
    mundo.claves.push(clave);
    return clave;
  },
}));
const accion = (nombre: string) => ({
  bind: (...ligadas: unknown[]) => {
    mundo.ligadas.push({ accion: nombre, args: ligadas });
    return () => Promise.resolve({ error: null });
  },
});
vi.mock("../../apps/web/app/s/app/acciones-de-nombre-de-familia", () => ({
  crearFamiliaAccion: accion("crear"),
  renombrarFamiliaAccion: accion("renombrar"),
}));
vi.mock("../../apps/web/app/s/app/acciones-de-familias", () => ({
  cambiarElEstadoDeLaFamiliaAccion: accion("estado"),
}));
vi.mock("../../apps/web/app/s/app/acciones-de-familia", () => ({
  guardarInterruptoresDeFamiliaAccion: accion("interruptores"),
  quitarProductoDeFamiliaAccion: accion("quitar"),
}));
vi.mock("../../apps/web/servidor/sesion", () => ({
  dependenciasDeSesion: {},
  empresaDelPedido: () =>
    Promise.resolve({
      puerta: { marca: { nombre: "Marca de prueba" } },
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

const A = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const C = "7d2e1f00-1111-4222-8333-944455556666";
const BASE = "../../apps/web/app/s/app/(operacion)/catalogo/familias";
type Pagina = (p: Record<string, unknown>) => Promise<unknown>;
const cargar = (ruta: string): Promise<{ default: Pagina }> =>
  import(/* @vite-ignore */ `${BASE}${ruta}`);

const html = async (ruta: string, props: Record<string, unknown> = {}) => {
  const { default: Pagina } = await cargar(ruta);
  return renderToStaticMarkup((await Pagina(props)) as ReactNode);
};
const texto = async (ruta: string, props?: Record<string, unknown>) =>
  (await html(ruta, props)).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const h1 = (marcado: string) => [...marcado.matchAll(/<h1\b[^>]*>(.*?)<\/h1>/g)].map((m) => m[1]);
const responde = (que: string, r: Respuesta<unknown>) => {
  mundo.respuesta[que] = r;
};
const puede = (acciones: string[]) => {
  mundo.permisos = {
    ok: true,
    valor: { acciones, modulos: { activos: ["catalogo"], enSoloLectura: [] } },
  };
};
const CAFES = {
  id: A,
  nombre: "Cafés",
  activa: true,
  version: 3,
  agruparEnCarta: false,
  agruparEnPos: false,
  miembros: [],
};
const props = (id = A) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  Object.assign(mundo, { llamadas: [], claves: [], ligadas: [], respuesta: {} });
  responde("lista", {
    ok: true,
    dato: [{ id: A, nombre: "Cafés", activa: true, version: 3, miembros: 2 }],
  });
  responde("una", { ok: true, dato: CAFES });
  puede(["productos.ver", "productos.editar"]);
});

describe("la lista de familias: «Nueva familia»", () => {
  it("con productos.editar ofrece «Nueva familia» al final, hacia el alta", async () => {
    expect(await html("/page")).toMatch(
      /<a [^>]*href="\/catalogo\/familias\/nueva"[^>]*>Nueva familia<\/a>/,
    );
  });

  it("sin productos.editar, o sin poder leer los permisos, no se ofrece", async () => {
    puede(["productos.ver"]);
    expect(await html("/page")).not.toContain("Nueva familia");
    mundo.permisos = { ok: false, error: "SIN_PERMISO" };
    expect(await html("/page")).not.toContain("Nueva familia");
  });
});

describe("la ficha de la familia: «Nombre»", () => {
  it("con productos.editar lleva a renombrar; sin permiso sale apagado, no desaparece", async () => {
    expect(await html("/[id]/page", props())).toMatch(
      new RegExp(`<a [^>]*href="/catalogo/familias/${A}/nombre"[^>]*>Nombre</a>`),
    );
    puede(["productos.ver"]);
    const sin = await html("/[id]/page", props());
    expect(sin).not.toContain("/nombre");
    expect(sin).toMatch(/<button[^>]*disabled[^>]*>Nombre/);
  });
});

describe("la página de la familia nueva", () => {
  const RUTA = "/nueva/page";

  it("un solo h1, «Nueva familia», y un campo «Nombre» vacío con «Cancelar» a la lista y «Guardar»", async () => {
    const marcado = await html(RUTA);
    expect(h1(marcado)).toEqual(["Nueva familia"]);
    expect(marcado).toMatch(/<label[^>]*>Nombre<\/label>/);
    expect(marcado).toMatch(/<input[^>]*name="nombre"[^>]*value=""/);
    expect(marcado.match(/<input/g)).toHaveLength(1);
    expect(marcado).toMatch(/<a [^>]*href="\/catalogo\/familias"[^>]*>Cancelar<\/a>/);
    expect(marcado).toMatch(/<button[^>]*>Guardar/);
  });

  it("fija UNA clave de creación por apertura y la liga sola a la acción; abrir otra vez es otra clave", async () => {
    await html(RUTA);
    expect(mundo.ligadas).toEqual([{ accion: "crear", args: [null, "clave-1"] }]);
    await html(RUTA);
    expect(mundo.ligadas.map((l) => l.args)).toEqual([
      [null, "clave-1"],
      [null, "clave-2"],
    ]);
    expect(await html(RUTA)).not.toContain("clave-");
  });

  it("«Guardar» sale apagado con el nombre vacío; sin productos.editar o sin poder leer los permisos, también", async () => {
    expect(await html(RUTA)).toMatch(/<button[^>]*disabled[^>]*>Guardar/);
    puede(["productos.ver"]);
    expect(await html(RUTA)).toMatch(/<button[^>]*disabled[^>]*>Guardar/);
    mundo.permisos = { ok: false, error: "SIN_PERMISO" };
    expect(await html(RUTA)).toMatch(/<button[^>]*disabled[^>]*>Guardar/);
  });
});

describe("la página del nombre de una familia", () => {
  const RUTA = "/[id]/nombre/page";

  it("un solo h1 con el nombre de la familia, el campo «Nombre» con el nombre actual y «Cancelar» a la ficha", async () => {
    const marcado = await html(RUTA, props());
    expect(h1(marcado)).toEqual(["Cafés"]);
    expect(marcado).toMatch(/<input[^>]*name="nombre"[^>]*value="Cafés"/);
    expect(marcado).toMatch(/<button[^>]*type="submit"[^>]*>Guardar/);
    expect(marcado).toMatch(new RegExp(`<a [^>]*href="/catalogo/familias/${A}"[^>]*>Cancelar</a>`));
  });

  it("pide la familia con el contexto del servidor y el id de la dirección, y liga la versión que vio a la acción", async () => {
    await html(RUTA, props());
    expect(mundo.llamadas).toEqual([{ que: "una", args: [{ id: "contexto" }, A] }]);
    expect(mundo.ligadas).toEqual([{ accion: "renombrar", args: [null, A, 3] }]);
  });

  it("sin productos.editar «Guardar» sale apagado", async () => {
    puede(["productos.ver"]);
    expect(await html(RUTA, props())).toMatch(/<button[^>]*disabled[^>]*>Guardar/);
  });

  it("una familia que no es de la empresa sale como el genérico, sin formulario", async () => {
    responde("una", { ok: false, error: errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA") });
    const marcado = await html(RUTA, props(C));
    expect(marcado).not.toContain("<form");
    expect(await texto(RUTA, props(C))).toContain("Esta acción no está permitida");
  });
});
