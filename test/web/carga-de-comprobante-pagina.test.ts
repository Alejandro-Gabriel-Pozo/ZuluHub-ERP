import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as SucursalElegida from "../../apps/web/servidor/sucursal-elegida";
import { errorDeCodigo, type Respuesta } from "../../src/capacidades/experiencia/respuesta";

/// <reference path="../../apps/web/ui/css-modules.d.ts" />

/**
 * La página «Cargar comprobante» (CVC-3c-2): pide al servidor con el contexto de la empresa, liga a la acción el id de ESTE intento (la clave de idempotencia) y la sucursal que verificó el servidor, y pinta cada
 * situación con textos del catálogo. Se ve con `ventas_cargadas.cargar` (los tres roles); sin ella, con el módulo cerrado o sin poder leer los permisos, el genérico y nada más. Un solo `h1`.
 */
vi.mock("server-only", () => ({}));
const mundo = vi.hoisted(
  (): {
    acciones: string[] | null;
    datos: unknown;
    ids: string[];
    ligadas: unknown[][];
    ligadasDeLaBusqueda: unknown[][];
    llamadasDeDatos: number;
  } => ({
    acciones: [],
    datos: null,
    ids: [],
    ligadas: [],
    ligadasDeLaBusqueda: [],
    llamadasDeDatos: 0,
  }),
);
vi.mock("../../apps/web/servidor/sucursal-elegida", async (importOriginal) => ({
  ...(await importOriginal<typeof SucursalElegida>()),
  sucursalDelPedido: () =>
    Promise.resolve({ ok: true, dato: { elegibles: [], elegida: null, efectiva: "" } }),
}));
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    consultasDeEmpresas: () => ({
      permisosDelActor: () =>
        Promise.resolve(
          mundo.acciones === null
            ? { ok: false }
            : {
                ok: true,
                valor: {
                  acciones: mundo.acciones,
                  modulos: { activos: ["venta_sin_emision"], enSoloLectura: [] },
                },
              },
        ),
    }),
  },
}));
vi.mock("../../apps/web/servidor/ventas-cargadas", () => ({
  cargarLosDatosParaCargar: () => {
    mundo.llamadasDeDatos += 1;
    return Promise.resolve(mundo.datos);
  },
  nuevoIdDeAltaDeVentaCargada: () => {
    const id = `id-${String(mundo.ids.length + 1)}`;
    mundo.ids.push(id);
    return id;
  },
}));
vi.mock("../../apps/web/app/s/app/acciones-de-ventas-cargadas", () => ({
  buscarCobrosAccion: {
    bind: () => () => Promise.resolve({ error: null, cobros: [], siguiente: null }),
  },
  buscarClientesAccion: () => Promise.resolve({ error: null, clientes: [] }),
  buscarTicketsAccion: { bind: () => () => Promise.resolve({ error: null, tickets: [] }) },
  buscarFacturasAccion: {
    bind: (...ligadas: unknown[]) => {
      mundo.ligadasDeLaBusqueda.push(ligadas);
      return () => Promise.resolve({ error: null, facturas: [] });
    },
  },
  cargarComprobanteAccion: {
    bind: (...ligadas: unknown[]) => {
      mundo.ligadas.push(ligadas);
      return () => Promise.resolve({ error: null, guardado: null });
    },
  },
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

const SUCURSAL = "9a9a9a9a-1111-4222-8333-444455556666";
const PUNTO = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const CONCEPTO = "1a1a1a1a-1111-4222-8333-444455556666";
const RAIZ = "../../apps/web/app/s/app/(operacion)/ventas-cargadas";
const html = async () => {
  const { default: Pagina } = (await import(/* @vite-ignore */ `${RAIZ}/cargar/page`)) as {
    default: () => Promise<unknown>;
  };
  return renderToStaticMarkup((await Pagina()) as ReactNode);
};
const h1 = (marcado: string) => [...marcado.matchAll(/<h1\b[^>]*>(.*?)<\/h1>/g)].map((m) => m[1]);
const ok = <D>(dato: D): Respuesta<D> => ({ ok: true, dato });
const datos = (parcial: Record<string, unknown> = {}) =>
  ok({
    sucursal: { id: SUCURSAL, nombre: "Centro", activa: true },
    sucursalesParaElegir: [],
    fecha: "2026-12-10",
    puntos: [
      {
        id: PUNTO,
        numero: 7,
        letrasPermitidas: ["A", "B"],
        letrasVerificables: true,
        siguientes: [{ tipo: "FACTURA_A", numero: 434 }],
      },
    ],
    conceptos: [{ id: CONCEPTO, nombre: "Alojamiento", alicuotaPorDefecto: "21" }],
    medios: [],
    ...parcial,
  });

beforeEach(() => {
  Object.assign(mundo, {
    acciones: ["ventas_cargadas.ver", "ventas_cargadas.cargar"],
    datos: datos(),
    ids: [],
    ligadas: [],
    ligadasDeLaBusqueda: [],
    llamadasDeDatos: 0,
  });
});

describe("la página «Cargar comprobante»", () => {
  it("con `cargar` dibuja el formulario con un solo h1 y liga a la acción el id de este intento y la sucursal que verificó el servidor", async () => {
    const marcado = await html();
    expect(h1(marcado)).toEqual(["Cargar comprobante"]);
    expect(marcado).toContain("Punto de venta externo");
    expect(marcado).toContain("434");
    expect(mundo.ids).toEqual(["id-1"]);
    expect(mundo.ligadas).toEqual([[null, "id-1", SUCURSAL]]);
    expect(mundo.ligadasDeLaBusqueda).toEqual([[null, SUCURSAL]]);
  });

  it("abrir de nuevo es otro intento (otro id)", async () => {
    await html();
    await html();
    expect(mundo.ids).toEqual(["id-1", "id-2"]);
  });

  it("sin puntos activos o sin conceptos dice por qué y no ofrece «Guardar»", async () => {
    mundo.datos = datos({ puntos: [] });
    expect(await html()).toContain("Todavía no hay puntos de venta externos en esta sucursal.");
    mundo.datos = datos({ conceptos: [] });
    const sinConceptos = await html();
    expect(sinConceptos).toContain(
      "Pedí a un gerente o administrador que cree el concepto que falta.",
    );
    expect(sinConceptos).not.toContain("Guardar");
  });

  it("sin `cargar` (o sin poder leer los permisos) no hay formulario y no pide nada al servidor", async () => {
    mundo.acciones = ["ventas_cargadas.ver"];
    expect(await html()).not.toContain("<form");
    mundo.acciones = null;
    expect(await html()).not.toContain("<form");
    expect(mundo.llamadasDeDatos).toBe(0);
    expect(mundo.ids).toEqual([]);
  });

  it("si el servidor rechaza (por ejemplo, sin sucursal elegida) muestra el error y no liga ninguna acción", async () => {
    mundo.datos = { ok: false, error: errorDeCodigo("SIN_PERMISO") };
    expect(await html()).not.toContain("Punto de venta externo");
    expect(mundo.ligadas).toEqual([]);
  });
});
