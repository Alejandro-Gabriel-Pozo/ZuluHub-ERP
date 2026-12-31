import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorDeCodigo } from "../../src/capacidades/experiencia/respuesta";
import { delContenido } from "./contenido-de-la-pagina";

/// <reference path="../../apps/web/ui/css-modules.d.ts" />

/**
 * La página «Tickets del día» cuando la lectura se rechaza por permiso: dice cuál falta (DEC-PAN-138). Previene: que la lista entera muestre «No tenés permiso para hacer esto.» sin que la
 * persona sepa qué pedir (falta ver las ventas, o ver los comprobantes con algún ticket facturado en la jornada).
 */
vi.mock("server-only", () => ({}));
const mundo = vi.hoisted((): { acciones: string[] } => ({ acciones: [] }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  redirect: () => undefined,
}));
vi.mock("../../apps/web/servidor/sucursal-elegida", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  sucursalDelPedido: () =>
    Promise.resolve({ ok: true, dato: { elegibles: [], elegida: null, efectiva: "" } }),
}));
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    consultasDeEmpresas: () => ({
      permisosDelActor: () =>
        Promise.resolve({
          ok: true,
          valor: {
            acciones: mundo.acciones,
            modulos: { activos: ["ventas", "facturacion"], enSoloLectura: [] },
          },
        }),
    }),
  },
}));
vi.mock("../../apps/web/servidor/sesion", () => ({
  dependenciasDeSesion: {},
  empresaDelPedido: () =>
    Promise.resolve({
      puerta: { marca: { nombre: "Marca de prueba" } },
      entrada: {
        ok: true,
        dato: { tipo: "ENTRA", empresa: { nombre: "Empresa" }, contexto: { id: "contexto" } },
      },
    }),
}));
vi.mock("../../apps/web/servidor/tickets-del-dia", () => ({
  ticketsDelDiaDeLaPagina: () =>
    Promise.resolve({ ok: false, error: errorDeCodigo("SIN_PERMISO") }),
}));

const RUTA = "../../apps/web/app/s/app/(operacion)/ventas/tickets-del-dia/page";
const contenido = async () => {
  const { default: Pagina } = (await import(/* @vite-ignore */ RUTA)) as {
    default: () => Promise<unknown>;
  };
  return delContenido(renderToStaticMarkup((await Pagina()) as ReactNode));
};

describe("la página «Tickets del día» sin permiso", () => {
  beforeEach(() => {
    mundo.acciones = [];
  });

  it("sin ver las ventas, nombra ese permiso", async () => {
    mundo.acciones = ["comprobantes.ver"];
    expect(await contenido()).toContain("«Ver las ventas»");
  });

  it("sin ver los comprobantes (hay un ticket facturado), nombra ese permiso", async () => {
    mundo.acciones = ["ventas.ver"];
    const marcado = await contenido();
    expect(marcado).toContain("«Ver los comprobantes»");
    expect(marcado).not.toContain("«Ver las ventas»");
  });
});
