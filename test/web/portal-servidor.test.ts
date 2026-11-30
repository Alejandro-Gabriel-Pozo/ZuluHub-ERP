import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El servidor del portal (`apps/web/servidor/portal.ts`): fino a propósito. Resuelve quién actúa con `conLaEmpresa` y delega en la composición el pedido tal cual: la empresa y la persona
 * las fija el servidor, no el formulario. La validez de cada dato la decide la composición (`entradas-de-portal.test.ts`), no esta capa.
 */
vi.mock("server-only", () => ({}));
const mundo = vi.hoisted(() => ({ pedidos: [] as unknown[][] }));
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: { casosDeUsoDePortal: () => ({}), consultasDePortal: () => ({}) },
}));
vi.mock("../../apps/web/servidor/sesion", () => ({ dependenciasDeSesion: { respuesta: {} } }));
vi.mock("../../apps/web/servidor/con-la-empresa", () => ({
  conLaEmpresa: (hacer: (contexto: unknown) => Promise<unknown>) => hacer({ empresaId: "e1" }),
}));
vi.mock("../../src/composicion/portal-web", () => ({
  guardarElPortal: (...args: unknown[]) => {
    mundo.pedidos.push(["guardar", ...args]);
    return Promise.resolve({ ok: true, dato: {} });
  },
  verElPortal: (...args: unknown[]) => {
    mundo.pedidos.push(["ver", ...args]);
    return Promise.resolve({ ok: true, dato: null });
  },
}));

import { cargarElPortal, guardarElPortalDeLaEmpresa } from "../../apps/web/servidor/portal";

beforeEach(() => {
  mundo.pedidos.length = 0;
});

describe("el servidor del portal", () => {
  it("guardar delega con el contexto que resolvió el servidor y el pedido tal cual", async () => {
    const pedido = { portalId: "p", variante: "A", empresaId: "otra" };
    await guardarElPortalDeLaEmpresa(pedido);
    expect(mundo.pedidos).toHaveLength(1);
    expect(mundo.pedidos[0]?.[0]).toBe("guardar");
    expect(mundo.pedidos[0]?.[2]).toEqual({ empresaId: "e1" });
    expect(mundo.pedidos[0]?.[3]).toBe(pedido);
  });

  it("cargar pide el portal con el contexto de la página", async () => {
    const contexto = { empresaId: "e9" } as never;
    expect(await cargarElPortal(contexto)).toEqual({ ok: true, dato: null });
    expect(mundo.pedidos[0]?.[2]).toBe(contexto);
  });
});
