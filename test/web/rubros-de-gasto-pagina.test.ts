import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as SucursalElegida from "../../apps/web/servidor/sucursal-elegida";
import { errorDeCodigo, type Respuesta } from "../../src/capacidades/experiencia/respuesta";

/// <reference path="../../apps/web/ui/css-modules.d.ts" />

/**
 * La página «Rubros de gasto» (Compras GS-1): pide la lista al servidor con el contexto de la empresa, liga a las acciones lo que la persona vio (el id de ESTE intento de alta, o el rubro y su versión) y pinta
 * cada situación con textos del catálogo: el campo «Nuevo rubro» con «Guardar» apagado mientras esté vacío, «Desactivar» en cada rubro activo, la marca «Desactivado» sin botón en los desactivados y el error
 * genérico (sin formulario) para quien no puede mirar. Un solo `h1`.
 */
vi.mock("server-only", () => ({}));
vi.mock("../../apps/web/servidor/sucursal-elegida", async (importOriginal) => ({
  ...(await importOriginal<typeof SucursalElegida>()),
  sucursalDelPedido: () =>
    Promise.resolve({ ok: true, dato: { elegibles: [], elegida: null, efectiva: "" } }),
}));
const mundo = vi.hoisted(
  (): {
    llamadas: unknown[][];
    respuesta: unknown;
    ids: string[];
    ligadas: { accion: string; args: unknown[] }[];
  } => ({ llamadas: [], respuesta: null, ids: [], ligadas: [] }),
);
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    consultasDeEmpresas: () => ({
      permisosDelActor: () =>
        Promise.resolve({
          ok: true,
          valor: {
            acciones: ["rubros_de_gasto.administrar"],
            modulos: { activos: ["compras"], enSoloLectura: [] },
          },
        }),
    }),
  },
}));
vi.mock("../../apps/web/servidor/rubros-de-gasto", () => ({
  cargarLosRubrosDeGasto: (...args: unknown[]) => {
    mundo.llamadas.push(args);
    return Promise.resolve(mundo.respuesta);
  },
  nuevoIdDeRubro: () => {
    const id = `id-${String(mundo.ids.length + 1)}`;
    mundo.ids.push(id);
    return id;
  },
}));
const accion = (nombre: string) => ({
  bind: (...ligadas: unknown[]) => {
    mundo.ligadas.push({ accion: nombre, args: ligadas });
    return () => Promise.resolve({ error: null });
  },
});
vi.mock("../../apps/web/app/s/app/acciones-de-rubros-de-gasto", () => ({
  crearRubroAccion: accion("crear"),
  desactivarRubroAccion: accion("desactivar"),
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
const B = "7d2e1f00-1111-4222-8333-944455556666";
const C = "5a5a5a5a-1111-4222-8333-444455556666";
const RUTA = "../../apps/web/app/s/app/(operacion)/compras/rubros-de-gasto/page";
type Pagina = () => Promise<unknown>;
const html = async () => {
  const { default: Pagina } = (await import(/* @vite-ignore */ RUTA)) as { default: Pagina };
  return renderToStaticMarkup((await Pagina()) as ReactNode);
};
const h1 = (marcado: string) => [...marcado.matchAll(/<h1\b[^>]*>(.*?)<\/h1>/g)].map((m) => m[1]);
const responde = (r: Respuesta<unknown>) => {
  mundo.respuesta = r;
};

beforeEach(() => {
  Object.assign(mundo, { llamadas: [], ids: [], ligadas: [], respuesta: null });
  responde({
    ok: true,
    dato: [
      { id: A, nombre: "Alquiler", activo: true, version: 3 },
      { id: B, nombre: "Electricidad", activo: true, version: 1 },
      { id: C, nombre: "Gas", activo: false, version: 2 },
    ],
  });
});

describe("la página «Rubros de gasto»", () => {
  it("un solo h1; un campo «Nuevo rubro» vacío con «Guardar» apagado; la lista con los activos primero", async () => {
    const marcado = await html();
    expect(h1(marcado)).toEqual(["Rubros de gasto"]);
    expect(marcado).toMatch(/<label[^>]*>Nuevo rubro<\/label>/);
    expect(marcado).toMatch(/<input[^>]*name="nombre"[^>]*value=""/);
    expect(marcado.match(/<input/g)).toHaveLength(1);
    expect(marcado).toMatch(/<button[^>]*disabled[^>]*>Guardar/);
    const nombres = [...marcado.matchAll(/<span class="[^"]*nombre[^"]*">([^<]*)<\/span>/g)].map(
      (m) => m[1],
    );
    expect(nombres).toEqual(["Alquiler", "Electricidad", "Gas"]);
  });

  it("«Desactivar» en cada rubro activo; el desactivado queda a la vista con «Desactivado» y sin botón", async () => {
    const marcado = await html();
    expect(marcado.match(/>Desactivar</g)).toHaveLength(2);
    expect(marcado).toContain("Desactivado");
    const filaDelGas = marcado.split("<li").find((f) => f.includes("Gas")) ?? "";
    expect(filaDelGas).toContain("Desactivado");
    expect(filaDelGas).not.toContain("<button");
  });

  it("pide la lista con el contexto del servidor, fija UN id de alta por apertura y liga a cada «Desactivar» el rubro y la versión que se vieron", async () => {
    await html();
    expect(mundo.llamadas).toEqual([[{ id: "contexto" }]]);
    expect(mundo.ligadas.filter((l) => l.accion === "crear")).toEqual([
      { accion: "crear", args: [null, "id-1"] },
    ]);
    expect(mundo.ligadas.filter((l) => l.accion === "desactivar").map((l) => l.args)).toEqual([
      [null, A, 3],
      [null, B, 1],
    ]);
    await html();
    expect(mundo.ligadas.filter((l) => l.accion === "crear").map((l) => l.args)).toEqual([
      [null, "id-1"],
      [null, "id-2"],
    ]);
    expect(await html()).not.toContain("id-");
  });

  it("una empresa sin rubros ve solo el campo (nace vacía)", async () => {
    responde({ ok: true, dato: [] });
    const marcado = await html();
    expect(marcado).toMatch(/<ul[^>]*aria-label="Rubros de gasto"><\/ul>/);
    expect(marcado).toMatch(/<label[^>]*>Nuevo rubro<\/label>/);
  });

  it("quien no puede mirar ve el mensaje genérico y ningún formulario ni botón", async () => {
    responde({ ok: false, error: errorDeCodigo("COMPRAS_ACCION_NO_PERMITIDA") });
    const marcado = await html();
    expect(marcado).toContain("Esta acción no está permitida");
    expect(marcado).not.toContain("Nuevo rubro");
    expect(marcado).not.toContain("Desactivar");
    expect(mundo.ligadas).toEqual([]);
  });
});
