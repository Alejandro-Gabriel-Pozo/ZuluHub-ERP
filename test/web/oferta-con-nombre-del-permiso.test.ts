import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ContextoOperativo } from "../../src/contexto/contexto";

/**
 * El motivo de «Devolver» con el cliente adelante (DEC-PAN-138): sin el permiso dice cuál pedir, con su nombre del catálogo de roles; con él no dice nada; con el módulo apagado dice ese motivo;
 * sin permisos leídos no ofrece y no afirma nada.
 */
vi.mock("server-only", () => ({}));
const mundo = vi.hoisted((): { respuesta: unknown } => ({ respuesta: null }));
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    consultasDeEmpresas: () => ({ permisosDelActor: () => Promise.resolve(mundo.respuesta) }),
  },
}));

const leer = (acciones: readonly string[], activos: readonly string[] = ["caja"]) => ({
  ok: true,
  valor: { acciones, modulos: { activos, enSoloLectura: [] } },
});

async function oferta() {
  const { ofertaConNombreDelPermiso } =
    await import("../../apps/web/servidor/permisos-de-la-persona");
  return ofertaConNombreDelPermiso({} as ContextoOperativo, "devoluciones.registrar");
}

describe("ofertaConNombreDelPermiso", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("sin el permiso dice cuál pedir, con su nombre", async () => {
    mundo.respuesta = leer([]);
    expect(await oferta()).toEqual({
      permitida: false,
      motivo:
        "No tenés permiso para hacer esto. Pedíselo a alguien con el permiso «Devolver dinero de un cobro».",
    });
  });

  it("con el permiso no hay motivo", async () => {
    mundo.respuesta = leer(["devoluciones.registrar"]);
    expect(await oferta()).toEqual({ permitida: true, motivo: null });
  });

  it("con el módulo apagado el motivo es ese, no el permiso", async () => {
    mundo.respuesta = leer([], []);
    const o = await oferta();
    expect(o.permitida).toBe(false);
    expect(o.motivo).not.toContain("Pedíselo");
  });

  it("si no se pudieron leer los permisos no ofrece y no afirma nada", async () => {
    mundo.respuesta = { ok: false, error: "X" };
    expect(await oferta()).toEqual({ permitida: false, motivo: null });
  });
});
