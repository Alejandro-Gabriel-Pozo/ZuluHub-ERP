import { beforeEach, describe, expect, it, vi } from "vitest";

/** `apps/web/servidor/clase-de-producto.ts`: un «sin permiso» (por ejemplo perdido con la ficha abierta) nombra cuál pedir. La composición y los permisos van simulados. */
const mundo = vi.hoisted((): { respuesta: unknown; pedidos: unknown[] } => ({
  respuesta: null,
  pedidos: [],
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("../../src/composicion/clase-de-producto-web", () => ({
  cambiarLaClaseDelProducto: () => Promise.resolve(mundo.respuesta),
}));
vi.mock("../../apps/web/servidor/composicion", () => ({ web: {} }));
vi.mock("../../apps/web/servidor/sesion", () => ({ dependenciasDeSesion: {} }));
vi.mock("../../apps/web/servidor/con-la-empresa", () => ({
  conLaEmpresa: (hacer: (contexto: unknown) => unknown) => hacer({}),
}));
vi.mock("../../apps/web/servidor/permisos-de-la-persona", () => ({
  errorConElPermisoQueFalta: (_c: unknown, error: { codigo: string }, acciones: string[]) => {
    mundo.pedidos.push(acciones);
    return Promise.resolve({ ...error, clave: "error.sin_permiso_con_nombre" });
  },
}));

import { cambiarLaClase } from "../../apps/web/servidor/clase-de-producto";

beforeEach(() => {
  Object.assign(mundo, { pedidos: [] });
});

describe("cambiarLaClase", () => {
  it("un rechazo pasa por el nombrado del permiso «productos.editar»", async () => {
    mundo.respuesta = { ok: false, error: { codigo: "SIN_PERMISO" } };
    const r = await cambiarLaClase("p", "REVENTA", 1);
    expect(r.error?.clave).toBe("error.sin_permiso_con_nombre");
    expect(mundo.pedidos).toEqual([["productos.editar"]]);
  });

  it("si sale bien no hay error ni se piden permisos", async () => {
    mundo.respuesta = { ok: true, dato: { productoId: "p" } };
    expect(await cambiarLaClase("p", "REVENTA", 1)).toEqual({ error: null });
    expect(mundo.pedidos).toEqual([]);
  });
});
